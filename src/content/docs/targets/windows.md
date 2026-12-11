---
title: Windows x64
description: 为 Windows x64 生成 COFF 对象和 PE32+ 命令行程序，调用 KERNEL32，并链接 Clang 的 COFF 对象。
sources:
  - README.md#构建宿主版与交叉编译
  - DESIGN.md#windows-x64-coff
  - DESIGN.md#平台库导入清单
  - RELEASE.md#范围
  - tests/CI.md#当前任务矩阵
  - targets/x86-64-windows-llp64.target
  - targets/kernel32.imports
  - tests/pe.sh
  - DESIGN.md#受管堆运行时
  - MEMORY_PRIMITIVES_DESIGN.md
  - tests/CI.md#当前任务矩阵
  - tests/windows-artifacts.sh
sourceCommit: befacc2
---

`x86-64-windows-llp64` 目标生成 AMD64 COFF 对象和 PE32+ 控制台程序。编译器在 macOS 或 Linux 上交叉生成产物，复制到 Windows x64 上运行。CI 在 Linux 上生成回归程序，再由 Windows x64 runner 运行并检查退出状态。

| 项目 | 值 |
| --- | --- |
| 目标 ID | `x86-64-windows-llp64` |
| `target.os`、`target.arch`、`target.abi` | `windows`、`x86_64`、`win64` |
| 数据模型 | LLP64：`long` 4 字节，指针 8 字节 |
| 调用约定 | Microsoft x64 |

目前没有在 Windows 上运行的 CCX 编译器，也没有 Windows 发布包。

## 生成程序

```ccx title="hello.ccx"
module example.hello;

extern "C" void *GetStdHandle(unsigned int handle);
extern "C" int WriteFile(void *file, const void *bytes, unsigned int size,
                         unsigned int *written, void *overlapped);

int main(void) {
    static const char text[] = "hello, Windows\r\n";
    unsigned int written = 0;
    void *out = GetStdHandle((unsigned int)-11);
    if (WriteFile(out, text, (unsigned int)(sizeof text - 1), &written, 0) == 0)
        return 1;
    return written == sizeof text - 1 ? 0 : 2;
}
```

```sh
ccx --target=x86-64-windows-llp64 --emit=exe hello.ccx -o hello.exe
file hello.exe
```

```text
hello.exe: PE32+ executable (console) x86-64, for MS Windows
```

`GetStdHandle` 的参数 `-11` 表示标准输出。在 Windows 上运行 `hello.exe` 输出 `hello, Windows`，退出状态为 0。

## 程序入口

控制台程序的入口必须是 `int main(void)`。内置链接器生成的入口桩调用 `main`，再把返回值交给 KERNEL32 的 `ExitProcess`。其他形式的 `main` 会报错：

```text
bad.ccx:2:1: PE entry must be int main(void): x86-64-windows-llp64
```

## KERNEL32 导入清单

程序能调用哪些 Windows 函数，由导入清单决定。默认清单 `kernel32.imports` 与目标描述放在同一目录，包含入口桩需要的 `ExitProcess` 和运行时用到的函数：

```text
imports 1;
dll "KERNEL32.dll";
symbol ExitProcess;
symbol GetCurrentProcessId;
symbol GetCurrentThreadId;
symbol GetStdHandle;
symbol WriteFile;
symbol RtlLookupFunctionEntry;
```

调用其他函数时报 `undefined COFF symbol`。用 `--import-library=FILE` 或构建清单的 `import-library` 添加清单，PE 程序可以导入多个 DLL。下面为 `USER32.dll` 的 `IsWindow` 添加清单：

```text title="user32.imports"
imports 1;
dll "USER32.dll";
symbol IsWindow;
```

```ccx title="window.ccx"
module example.window;

extern "C" int IsWindow(void *window);

int main(void) {
    return IsWindow(0) != 0 ? 1 : 0;
}
```

```sh
ccx --target=x86-64-windows-llp64 --emit=exe --import-library=user32.imports window.ccx -o window.exe
```

链接器按 DLL 分组写入导入表。指向导入函数的普通调用经间接跳转桩，Clang 生成的 `__imp_` 引用直接绑定到导入地址表。清单的完整规则见[平台库导入清单](/targets/import-libraries/)。

## 受管堆

Windows 程序没有仓库提供的宿主分配器，使用 `heap` 的程序要在构建清单中提供定义 `__ccx_heap_resize` 的分配器模块，并选用按字清零的 `runtime/heap_clear.ccx`。默认导入清单不含 Windows 的堆函数。[构建清单](/tools/build-manifest/)中的 `pool.ccx` 从静态数组划分内存，不调用系统函数，可以直接用于本目标：

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
mkdir -p build
ccx build heap-pool.build --target-file="$CCX_TARGETS/x86-64-windows-llp64.target" -o build/heap.exe
file build/heap.exe
```

```text
build/heap.exe: PE32+ executable (console) x86-64, for MS Windows
```

示例程序的入口是 `int main(void)`，符合 PE 入口的要求。在 Windows 上运行 `heap.exe`，退出状态为 42。运行时模块的取得方法见[构建清单](/tools/build-manifest/)，语言规则见[受管堆与借用](/reference/heap/)。

CI 用 ccx 仓库的自定义分配器夹具交叉生成 `managed-heap` 程序，由 Windows x64 runner 运行并检查退出状态为 42。

## COFF 对象

`--emit=obj` 生成 COFF 对象。对象中的 Windows 函数可以保持未解析，最终链接时再读取导入清单：

```sh
ccx --target=x86-64-windows-llp64 --emit=obj window.ccx -o window.obj
ccx --target=x86-64-windows-llp64 --emit=exe --import-library=user32.imports window.obj -o window.exe
```

对象包含供 Windows 展开栈使用的 `.pdata` 和 `.xdata`，大栈帧逐页探测。程序按 Microsoft x64 约定传参：前四个参数使用 `RCX`、`RDX`、`R8`、`R9`，调用者预留 32 字节栈空间；1、2、4、8 字节的聚合按标量传递，其余聚合传调用者副本的地址。

## 链接 Clang 对象

内置链接器接受 Clang 为 `x86_64-pc-windows-msvc` 生成的 COFF 对象：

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

```sh
clang --target=x86_64-pc-windows-msvc -O2 -ffreestanding -c add.c -o add.obj
ccx --target=x86-64-windows-llp64 --emit=obj use.ccx -o use.obj
ccx --target=x86-64-windows-llp64 --emit=exe use.obj add.obj -o use.exe
```

支持范围：

- 普通代码、数据、BSS 和展开记录，强符号。
- `REL32`、`REL32_1` 至 `REL32_5`、`ADDR64` 和 `ADDR32NB` 重定位。
- 链接时丢弃 CodeView 和 DWARF 调试节。
- COMDAT 节会报错。Clang 为 MSVC 目标生成的字符串字面量位于 COMDAT 节，所以含字符串字面量的 C 对象目前无法链接：

  ```text
  string.obj: COFF COMDAT section selection is unsupported: .rdata
  ```

- 暂不支持 COMDAT 选择、TLS、弱符号和归档。

PE 映像布局和 COFF 重定位的细节见[对象与链接](/internals/linking/)。
