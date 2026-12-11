---
title: 从 C 到 CCX：一个模块一个文件
description: 用一个单文件模块认识 CCX 程序的结构、编译命令和运行结果。
sidebar:
  label: 1. 从 C 到 CCX：一个模块一个文件
sources:
  - LANGUAGE.md#第一个模块程序
  - LANGUAGE.md#单个模块文件
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#私有定义的引用检查
  - LANGUAGE.md#函数与结构体方法
sourceCommit: befacc2
---

CCX 沿用 C 的声明、类型、表达式和语句，所以 C 程序的大部分写法可以直接搬过来。差别集中在两处：每个文件是一个模块，结构体可以带方法。本章用一个文件把这两处讲清楚。

[快速上手](/start/quick-start/)已经走完一遍完整流程，本章逐行解释那个程序为什么这样写。

## 一个文件就是一个模块

CCX 不用 `#include`。每个 `.ccx` 文件的第一条声明必须是 `module`，它给出这个文件的模块名：

```ccx
module example.first;
```

- 一个文件声明且只声明一个模块。缺少 `module` 时报错 `expected token: module`。
- 模块名由点分隔的标识符组成，通常按项目分层，例如 `example.first`。
- 各段都不能是保留关键字。写 `module example.bool;` 报错 `keyword cannot be used as an identifier: bool`。
- 扩展名 `.ccx` 的输入按模块编译。用别的文件名时加 `--input=module`。

模块名不要求与文件名一致，但用构建清单时须与清单登记的名称一致。名称与可见性的完整规则见[模块与名称](/reference/modules/)。

## 逐行看这个程序

```ccx title="first.ccx"
module example.first;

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

逐段对照 C：

- `struct Counter { int value; };` 与 C 完全相同，结尾的分号不能省。
- `impl Counter { ... }` 是 CCX 新增的块，为结构体添加方法。方法体内用 `self` 访问接收者，它是一个指针，所以写 `self->value`。**`impl` 块结尾不写分号**，这一点和结构体定义相反。
- `int main(void)` 与 C 相同，是程序入口。
- `struct Counter counter = {0};` 与 C 相同，把整个对象清零。声明结构体变量要写 `struct` 关键字，CCX 没有 C++ 那样省略 `struct` 的规则。
- `counter.add(40)` 是方法调用。点调用把 `counter` 的地址传给 `add`，等价于 C 里手写 `add(&counter, 40)`。
- `return counter.value;` 把 42 作为退出状态返回。

方法不改变对象布局：`struct Counter` 的大小和字段偏移与不写 `impl` 时一样。接收者、`const` 方法和箭头调用见[结构体与方法](/guide/structs-and-methods/)。

## 编译并运行

用 `--emit=exe` 生成可执行文件，`--target=ID` 选择目标，`-o` 指定输出路径：

```sh
ccx --target=aarch64-macos-lp64 --emit=exe first.ccx -o first
./first; echo $?    # 42
```

两个默认值容易踩：

- 省略 `--emit` 时生成的是**目标对象**，不是可执行文件。生成程序总要写 `--emit=exe`。
- 省略 `--target` 时默认目标是 `riscv64-linux-lp64`。在 macOS 或其他架构上生成本机程序，必须显式写 `--target`。

本机平台对应的目标 ID、交叉编译和产物格式见[快速上手](/start/quick-start/#编译并运行)与[支持的目标](/targets/support/)。全部选项见 [ccx 命令行](/tools/cli/)。

单文件编译时，这个模块就是程序入口，`main` 是根。它只能导入 `target.layout` 和 `target.linux` 这两个目标模块；导入别的源码模块会报错。程序由多个文件组成时，改用构建清单和 `ccx build`，见[多模块项目与构建清单](/guide/build-manifest/)。

## 用退出状态表达结果

CCX 目前没有面向用户的输出接口，没有 `printf` 可用。本指南的示例用两种方式表达结果：

- **退出状态**：`main` 的返回值就是进程的退出状态，用 `echo $?` 查看。
- **原生测试**：用 `#test` 写断言，由 `ccx test` 运行并报告，见[测试](/guide/testing/)。

需要真正输出时，用 `extern "C"` 调用 C 库函数，见[和 C 代码协作](/guide/c-interop/)。

## main 的写法

入口用这两种签名之一：

```ccx
int main(void) { /* ... */ }
int main(int argc, char **argv) { /* ... */ }
```

`main` 是私有定义，不需要 `export`，也不能用 `extern "C"` 声明。

非 `void` 函数的控制流不能到达函数体末尾，否则报错 `control reaches end of non-void function`，诊断里给出该函数的模块限定名。

`main` 是唯一的例外——到达末尾时返回 0。所以一个只有副作用的 `main` 可以不写 `return`，其他函数不行。完整规则见[函数与结构体方法](/reference/functions/)。

## 只报错误，不报警告

CCX 不输出警告。出错时不生成产物，以状态 1 退出，并给出文件、行、列和原因。

最常遇到的是私有定义引用检查。模块里的私有函数、方法和对象必须能从程序入口到达，否则报错。例如在 `first.ccx` 里加一个没被调用的函数：

```ccx
int helper(void) {
    return 1;
}
```

编译时报告：

```text
first.ccx:20:1: unreferenced private definition: helper
ccx: private definition check failed
```

这条检查会一次列出所有不可达的定义，包括只互相引用、外部无法进入的一组定义。删掉它，或者让 `main` 调用它，即可通过。规则细节见[私有定义的引用检查](/reference/modules/#私有定义的引用检查)。

## 下一步

- [类型与声明](/guide/types/)：C23 拼写与比 C 更严格的检查。
- [结构体与方法](/guide/structs-and-methods/)：接收者、`const` 方法与结构体组合。
- [模块](/guide/modules/)：把程序拆成多个文件，用 `import` 和 `export` 控制可见性。
