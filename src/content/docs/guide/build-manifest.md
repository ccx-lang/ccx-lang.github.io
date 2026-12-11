---
title: 多模块项目与构建清单
description: 用构建清单描述多模块程序，并用 `ccx build` 构建。
sidebar:
  label: 6. 多模块项目与构建清单
sources:
  - DESIGN.md#模块构建
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#第一个模块程序
  - src/build.ccx
sourceCommit: befacc2
---

构建清单是一个文本文件，登记程序由哪些模块组成、用哪个目标描述、产物写到哪里。`ccx build 清单` 按清单编译并链接。程序超过一个文件就要用它。

## 一个两模块项目

```ccx title="counter.ccx"
module example.counter;

export struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }

    int get(void) const {
        return self->value;
    }
}
```

```ccx title="main.ccx"
module example.main;
import example.counter as counter;

int main(void) {
    struct counter::Counter c = {0};
    c.add(42);
    return c.get();
}
```

```text title="example.build"
# 两个模块组成的程序
module example.counter counter.ccx
module example.main main.ccx
entry example.main
output build/example
```

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
mkdir -p build
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/example; echo $?    # 42
```

依赖关系不写在清单里——它来自源码的 `import`。清单只登记「有哪些模块」和「从哪个入口开始」。

## 四条基本指令

| 指令 | 作用 | 可否重复 |
| --- | --- | --- |
| `module 模块名 路径` | 登记模块源码 | 是，模块名不能重复 |
| `entry 模块名` | 选择提供 `main` 的入口模块 | 否 |
| `output 路径` | 默认产物路径 | 否 |
| `target 路径` | 目标描述文件 | 否 |

格式要点：

- 每行一条指令，`指令 值`，空格或制表符分隔。值是指令之后的整行剩余部分，不支持引号和转义。
- 空行和首个非空白字符为 `#` 的行是注释。`#` 出现在行中其他位置属于值。
- **清单里的路径相对于运行 `ccx` 的当前目录**，不是清单所在目录。
- 至少要有一条 `module`。诊断带清单路径和行号。
- `output` 的上级目录必须已存在，否则报 `cannot open output`——所以上面先 `mkdir -p build`。

`entry` 决定构建的根。省略它时私有的 `main` 会报未引用（见[模块](/guide/modules/#私有定义必须可达)）。`--emit=obj` 也可以用 `entry` 选根；Wasm 目标没有程序入口，清单里出现 `entry` 会报错。

## 目标怎么写

`target` 的值**只能是路径**，不按目标 ID 查找。写 `target aarch64-macos-lp64` 会被当作当前目录下的文件名：

```text
aarch64-macos-lp64: cannot open input
```

三种可选写法：

- **清单省略 `target`，命令行给 `--target-file`**。同一份清单能构建不同目标，推荐这种。
- 在 `target` 里写本机绝对路径。清单因此只适用于这台机器和这个版本。
- 把目标描述复制到项目的 `targets/` 目录，写相对路径。**被引用的文件要一起复制**：同名的 `.target.reloc`、`imports.from` 引用的导入清单、`rules.from` 引用的描述。例如 `aarch64-macos-lp64.target` 还需要 `aarch64-linux-lp64.target` 和 `libsystem.imports`。

命令行的 `--target-file=FILE` 覆盖清单的 `target`，`-o` 覆盖 `output`。两者都没给目标时报 `manifest requires a target description`，都没给输出时报 `manifest requires an output path`。

注意 `ccx build` 和 `ccx test` **都不接受 `--target=ID`**，那是直接编译时的选项。

## 纳入没被导入的模块

`link 模块名` 把模块作为构建的根，即使入口没有导入它。常用于只通过 `extern "C"` 符号使用的实现模块：

```ccx title="app.ccx"
module example.app;

extern "C" int increment(int value);

int main(void) {
    return increment(41);
}
```

```ccx title="impl.ccx"
module example.impl;

extern "C" int increment(int value) {
    return value + 1;
}
```

```text title="link.build"
module example.app app.ccx
module example.impl impl.ccx
entry example.app
link example.impl
output build/app
```

```sh
ccx build link.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/app; echo $?    # 42
```

`app.ccx` 没有 `import example.impl`，两个模块靠 C 符号对接。去掉 `link` 那一行，`example.impl` 就不在构建里，链接时报：

```text
app.ccx: undefined Mach-O symbol: increment
```

受管堆的运行时模块也是靠 `link` 纳入的，见[堆内存与借用](/guide/heap/#构建需要运行时模块)。

## 接口缓存

`--cache-dir=DIR` 为每个模块保存解析后的接口和生成的对象。再次构建时校验通过的记录直接复用，跳过该模块的语义分析和代码生成：

```sh
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" \
    --cache-dir=build/cache --stats=build/cold.stats
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" \
    --cache-dir=build/cache --stats=build/warm.stats
grep module build/warm.stats
```

第二次构建的统计如实显示两个模块都被复用：

```text
module example.counter reused
module example.main reused
```

`--stats=FILE` 写出本次构建的统计，可以不带 `--cache-dir` 单独使用。里面还有 `scanned`、`analyzed`、`generated`、`reused` 计数和各阶段纳秒耗时。

缓存键包含编译器可执行文件的内容、目标描述及其引用规则、优化级别、模块名、是否为 `entry`、模块源码，以及每个直接导入的公开接口摘要。因此：

- **只改函数体**：被改的模块重新编译，它的导入方继续复用。
- **改公开接口**：直接导入方也重新编译。
- 换编译器或换目标：全部重新编译。

缓存只用于可执行输出，不能与 `--emit=obj`、`--emit=host-c` 或 `--coverage-map` 同用。目录不存在时会连同上级一起创建。

## 为不同目标构建同一个项目

清单省略 `target` 时，换 `--target-file` 就能为别的目标构建，源码和清单都不用改：

```sh
ccx build example.build --target-file="$CCX_TARGETS/x86-64-linux-lp64.target" -o build/example-linux
ccx build example.build --target-file="$CCX_TARGETS/riscv64-linux-lp64.target" -o build/example-rv64
ccx build example.build --target-file="$CCX_TARGETS/x86-64-windows-llp64.target" -o build/example.exe
```

用 `file` 查看产物：

```text
ELF 64-bit LSB executable, x86-64, version 1 (SYSV), statically linked, not stripped
ELF 64-bit LSB executable, UCB RISC-V, soft-float ABI, version 1 (SYSV), statically linked, not stripped
PE32+ executable (console) x86-64, for MS Windows
```

Linux 产物是静态 ELF，不依赖动态链接器和共享库。各目标的运行方式和限制见[面向不同目标](/guide/targets/)。

## 生成对象再链接

`--emit=obj` 把全部可达模块写成一个对象，可以和其他对象一起链接：

```sh
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --emit=obj -o build/example.o
ccx --target=aarch64-macos-lp64 --emit=exe build/example.o -o build/example-linked
./build/example-linked; echo $?    # 42
```

这是把 C 编译器生成的对象接进来的入口，见[和 C 代码协作](/guide/c-interop/)。

## 常见报错

下面每条都实测过：

| 情形 | 报错 |
| --- | --- |
| `target` 写成 ID 而不是路径 | `aarch64-macos-lp64: cannot open input` |
| 清单和命令行都没给输出 | `manifest requires an output path` |
| 没给目标描述 | `manifest requires a target description` |
| `link` 漏了实现模块 | `undefined Mach-O symbol: increment` |
| 产物路径与输入源码相同 | `output path matches input` |
| 未知指令 | `unknown manifest directive` |

## 下一步

- [和 C 代码协作](/guide/c-interop/)：把 C 对象纳入构建。
- [面向不同目标](/guide/targets/)：交叉编译与条件导入。
- [测试](/guide/testing/)：`ccx test` 用同一份清单。
- [构建清单](/tools/build-manifest/)：全部指令与缓存键的完整定义。
