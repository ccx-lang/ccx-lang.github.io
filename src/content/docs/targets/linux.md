---
title: Linux
description: 为 RV64、AArch64 和 x86-64 Linux 生成静态 ELF，运行程序，使用系统调用号，并链接 C 对象。
sources:
  - README.md#构建宿主版与交叉编译
  - AGENTS.md#项目目标与当前状态
  - DESIGN.md#从机器码到可执行文件
  - DESIGN.md#webassembly
  - DESIGN.md#零依赖与自举
  - LANGUAGE.md#目标配置
  - LANGUAGE.md#与-c-对象链接
  - targets/riscv64-linux-lp64.target
  - targets/aarch64-linux-lp64.target
  - targets/x86-64-linux-lp64.target
  - DESIGN.md#受管堆运行时
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md
  - tests/CI.md#检查分类与放置
  - tests/language/managed_heap_allocator.build
sourceCommit: befacc2
---

CCX 为三个 Linux 目标生成静态 ELF 可执行文件。产物不依赖动态链接器和共享库，复制到对应架构的 Linux 上即可运行。三个目标都通过了三代自举验证。

| 目标 ID | 指令集与 ABI | `target.arch` | `target.abi` |
| --- | --- | --- | --- |
| `riscv64-linux-lp64` | RV64IM，LP64 | `riscv64` | `lp64` |
| `aarch64-linux-lp64` | AArch64，AAPCS64 | `aarch64` | `aapcs64` |
| `x86-64-linux-lp64` | x86-64，System V | `x86_64` | `sysv` |

省略 `--target` 时，`ccx` 默认使用 `riscv64-linux-lp64`。

## 生成程序

```ccx title="args.ccx"
module example.args;

int main(int argc, char **argv) {
    if (argc < 2)
        return 0;
    return argv[1][0];
}
```

```sh
ccx --target=x86-64-linux-lp64 --emit=exe args.ccx -o args
```

内置链接器为程序生成 `_start` 入口。入口从初始栈读取参数，调用 `main`，再以 `main` 的返回值退出。`main` 可以写成 `int main(void)` 或 `int main(int argc, char **argv)`。

在 x86-64 Linux 上运行 `./args A; echo $?`，输出 `65`，即字符 `A` 的值。

## 运行其他架构的程序

在对应架构的 Linux 上可以直接运行产物。在其他机器上可以用 QEMU 用户态运行：

```sh
ccx --target=riscv64-linux-lp64 --emit=exe args.ccx -o args-rv64
qemu-riscv64 args-rv64 A; echo $?
```

`qemu-aarch64` 和 `qemu-x86_64` 分别运行另外两个目标的产物。若系统已经通过 binfmt_misc 注册了 QEMU，可以直接执行 `./args-rv64`。

## 产物的形式

- 产物是 `ET_EXEC` 类型的静态 ELF，没有动态解释器和动态段。
- 程序从地址 `0x10000` 装载。代码和只读数据组成只读段，可写数据另成一段。各段的对齐为 64 KiB，同一产物可以在 4 KiB、16 KiB 和 64 KiB 页大小的内核上运行。
- `--emit=obj` 生成 ELF 可重定位对象，可以与其他对象一起交给 `ccx --emit=exe` 链接。

CCX 目前没有面向用户的输出接口，也不链接 C 标准库。在 Linux 程序中引用 `write` 等 C 库函数，链接时报 `undefined linked symbol`。示例用退出状态表达结果。

## 系统调用号

`target.linux` 模块提供目标描述中声明的系统调用号，例如 `linux::SYS_WRITE`。目前每个 Linux 目标声明了二十多个调用，例如 `SYS_READ`、`SYS_WRITE`、`SYS_OPENAT` 和 `SYS_EXIT`，完整列表见目标描述中的 `syscall` 声明。

```ccx title="sysno.ccx"
module example.sysno;

import target.linux as linux;

int main(void) {
    return linux::SYS_WRITE;
}
```

同一个名称在不同架构上的编号不同：这个程序在 AArch64 和 RV64 上返回 64，在 x86-64 上返回 1。

`target.linux` 只能在 Linux 目标上导入，为 macOS 生成时报 `target module requires a Linux target`。同一份源码要面向多个平台时，用 `#config` 只在 Linux 目标上启用导入：

```ccx title="platform.ccx"
module example.platform;

import target.layout as layout;
#config[target.os == "linux"]
import target.linux as linux;

static_assert(layout::CHAR_BIT == 8, "CCX uses 8-bit bytes");

int main(void) {
    return 0;
}
```

条件的写法见[目标配置](/reference/config/)。

## 受管堆

Linux 程序不链接 C 标准库，没有可用的宿主分配器。使用 `heap` 的程序要在构建清单中提供定义 `__ccx_heap_resize` 的分配器模块，并选用按字清零的 `runtime/heap_clear.ccx`。直接沿用 macOS 的清单时，链接报：

```text
runtime/heap_clear_darwin.ccx: undefined linked symbol: memset
```

[构建清单](/tools/build-manifest/)给出了示例程序 `heap.ccx`、从静态数组划分内存的分配器 `pool.ccx` 和清单 `heap-pool.build`，也说明了怎样从 ccx 源码取得运行时模块。同一份清单可以为三个 Linux 目标生成程序：

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
mkdir -p build
ccx build heap-pool.build --target-file="$CCX_TARGETS/x86-64-linux-lp64.target" -o build/heap-x86-64
ccx build heap-pool.build --target-file="$CCX_TARGETS/aarch64-linux-lp64.target" -o build/heap-aarch64
ccx build heap-pool.build --target-file="$CCX_TARGETS/riscv64-linux-lp64.target" -o build/heap-rv64
qemu-riscv64 build/heap-rv64; echo $?    # 42
```

三个程序的退出状态都是 42。只用 `span` 借用普通数组的程序不需要运行时，可以直接编译单个模块文件。语言规则见[受管堆与借用](/reference/heap/)。

CI 在三个 Linux 目标上执行 ccx 仓库的自定义分配器夹具 `tests/language/managed_heap_allocator.build`，并在 Linux 宿主上用 Clang 编译运行它的宿主 C 投影，核对引用复制、观察引用失效和实际的释放顺序。

## 链接 C 对象

CCX 不编译 C 源码，但可以链接 Clang 生成的小端 ELF64 可重定位对象。C 函数在 CCX 中用 `extern "C"` 声明，声明方式见 [C 链接](/reference/c-linkage/)。

```c title="add.c"
int add_c(int a, int b) { return a + b; }
```

```ccx title="use.ccx"
module example.use;

extern "C" int add_c(int a, int b);

int main(void) {
    return add_c(40, 2);
}
```

先分别生成对象，再一起链接：

```sh
clang --target=aarch64-linux-gnu -fno-pic -fno-pie -c add.c -o add.o
ccx --target=aarch64-linux-lp64 --emit=obj use.ccx -o use.o
ccx --target=aarch64-linux-lp64 --emit=exe use.o add.o -o use
```

程序返回 42。单文件编译只接受一个模块，CCX 模块和外部对象不能在同一条命令中混合输入。

Clang 选项按目标调整：

| 目标 | Clang 选项 |
| --- | --- |
| `riscv64-linux-lp64` | `--target=riscv64-linux-gnu -march=rv64im -mabi=lp64 -mno-relax -mcmodel=medany -fno-pic -fno-pie` |
| `aarch64-linux-lp64` | `--target=aarch64-linux-gnu -fno-pic -fno-pie` |
| `x86-64-linux-lp64` | `--target=x86_64-linux-gnu -fno-pic -fno-pie` |

支持范围：

- 强符号、代码和普通数据节、BSS、函数指针与节内地址。
- 不支持 PIC、TLS、弱符号、公共符号和 COMDAT。调试与常规展开元数据不参与链接。
- 暂不支持 `.a` 归档。
- ELF 符号表没有函数签名，外部对象按符号名匹配。调用双方的类型布局和调用约定须一致。

CCX 生成的对象仍检查目标和 C ABI 签名。重定位的处理方式见[对象与链接](/internals/linking/)。
