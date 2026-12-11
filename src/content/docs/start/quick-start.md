---
title: 快速上手
description: 写一个单文件模块，编译成本机程序运行，再交叉编译到其他目标。
sources:
  - LANGUAGE.md#单个模块文件
  - LANGUAGE.md#webassembly
  - README.md#构建宿主版与交叉编译
  - LANGUAGE.md#私有定义的引用检查
sourceCommit: befacc2
---

本页用一个文件走完 CCX 的基本流程：写一个模块，编译成本机程序并运行，再为其他目标生成产物。

开始前先[安装](/start/install/) CCX，确认 `ccx --version` 可以运行。单个模块文件直接编译从 0.2.0 起支持，0.2.0 发布之前请用从源码构建的开发版。

## 写一个模块

```ccx title="hello.ccx"
module example.hello;

struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }
}

int main(void) {
    struct Counter counter = {0};
    counter.add(40);
    counter.add(2);
    return counter.value;
}
```

- 每个源文件以 `module` 声明开头，`example.hello` 是模块名。
- `impl Counter` 为结构体添加方法。方法体内用 `self` 访问接收者，`counter.add(40)` 把 `counter` 的地址传给 `add`。
- `main` 的返回值就是程序的退出状态。CCX 目前没有面向用户的输出接口，示例用退出状态表达结果。

## 编译并运行

按本机平台选择目标 ID，用 `--emit=exe` 生成可执行文件，`-o` 指定输出路径。

```sh
ccx --target=aarch64-macos-lp64 --emit=exe hello.ccx -o hello
./hello; echo $?
```

程序返回 42。其他平台把目标换成对应的 ID：

| 本机平台 | 目标 ID |
| --- | --- |
| Apple Silicon macOS | `aarch64-macos-lp64` |
| Intel macOS | `x86-64-macos-lp64` |
| x86-64 Linux | `x86-64-linux-lp64` |
| AArch64 Linux | `aarch64-linux-lp64` |
| RV64 Linux | `riscv64-linux-lp64` |

省略 `--target` 时，默认目标是 `riscv64-linux-lp64`。省略 `--emit` 时生成目标对象，所以生成程序时总要写 `--emit=exe`。

## 编译错误

CCX 只报错误，不输出警告。出错时不生成产物，以状态 1 退出。例如在 `hello.ccx` 末尾加一个没有被调用的私有函数：

```ccx
int unused(void) {
    return 1;
}
```

编译时报告它的位置：

```text
hello.ccx:20:1: unreferenced private definition: unused
ccx: private definition check failed
```

模块中的私有函数、方法和对象必须从程序入口或导出定义可达。删掉这个函数，或者让 `main` 调用它，即可通过编译。

## 交叉编译

同一个编译器可以为任何已支持的目标生成产物，只需换一个 `--target`。

```sh
ccx --target=x86-64-linux-lp64 --emit=exe hello.ccx -o hello-linux
ccx --target=riscv64-linux-lp64 --emit=exe hello.ccx -o hello-rv64
ccx --target=x86-64-windows-llp64 --emit=exe hello.ccx -o hello.exe
```

用 `file` 查看产物格式：

```text
hello-linux: ELF 64-bit LSB executable, x86-64, version 1 (SYSV), statically linked, not stripped
hello-rv64:  ELF 64-bit LSB executable, UCB RISC-V, soft-float ABI, version 1 (SYSV), statically linked, not stripped
hello.exe:   PE32+ executable (console) x86-64, for MS Windows
```

Linux 产物是静态 ELF，不依赖动态链接器和共享库，复制到对应的 Linux 上即可运行。在其他架构上可以用 QEMU 用户态运行，例如 `qemu-riscv64 hello-rv64`。`hello.exe` 是 Windows x64 命令行程序。

WebAssembly 模块没有程序入口，由宿主调用显式导出的函数。`main` 在这里是普通的私有函数，导出时写出模块限定名：

```sh
ccx --target=wasm32-none --emit=exe --wasm-export=run=example.hello::main hello.ccx -o hello.wasm
node -e 'WebAssembly.instantiate(require("node:fs").readFileSync("hello.wasm")).then(({instance}) => console.log(instance.exports.run()))'
```

Node.js 输出 `42`。各平台的运行方式和限制见[支持的目标](/targets/support/)。

## 查看 IR 和对象

`--emit=ir` 输出文本 IR，`--emit=obj` 输出目标格式的对象文件：

```sh
ccx --target=aarch64-macos-lp64 --emit=ir hello.ccx -o hello.ir
ccx --target=aarch64-macos-lp64 --emit=obj hello.ccx -o hello.o
```

文本 IR 也可以作为输入再交给 `ccx`。IR 的格式见[文本 IR](/tools/ir/)，全部选项见 [ccx 命令行](/tools/cli/)。

## 下一步

- [从 C 到 CCX：一个模块一个文件](/guide/first-module/)：逐行理解单文件模块。
- [多模块项目与构建清单](/guide/build-manifest/)：程序由多个模块组成时，用构建清单和 `ccx build` 构建。
