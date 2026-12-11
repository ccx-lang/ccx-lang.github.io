---
title: CCX 是什么
description: CCX 的定位、主要特性、支持的输出平台和项目状态。
sources:
  - README.md
  - CHANGELOG.md#v0.1.0（2026-12-08）
  - LANGUAGE_PLAN.md#发展方向
  - LANGUAGE_PLAN.md#取舍原则
  - LANGUAGE.md#源文件与词法
  - RELEASE.md#版本号
  - DESIGN.md#零依赖与自举
  - README.md#受管堆示例
  - LANGUAGE.md#受管堆与借用
  - LANGUAGE_PLAN.md#当前优先项受管堆和借用
sourceCommit: befacc2
---

CCX 是一门保留 C 外形的现代系统语言，也是这门语言的编译器。它沿用 C 的声明、类型、表达式和语句，加入模块、结构体方法、目标配置和受管堆。编译器用 CCX 写成，可以自举。它按目标直接生成机器码或 WebAssembly，并用内置链接器输出可执行文件。

```ccx title="stack.ccx"
module example.stack;

import target.layout as layout;

static_assert(layout::CHAR_BIT == 8, "CCX uses 8-bit bytes");

struct Stack {
    int items[8];
    int count;
};

impl Stack {
    bool push(int value) {
        if (self->count == 8)
            return false;
        self->items[self->count++] = value;
        return true;
    }

    int top(void) const {
        return self->items[self->count - 1];
    }
}

int main(void) {
    struct Stack stack = {0};
    if (!stack.push(7) || !stack.push(42))
        return 1;
    return stack.top();
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe stack.ccx -o stack
./stack; echo $?    # 42
```

## 定位

- **现代 C。** 保留 C 的性能和底层操作能力，语法和类型沿用 C 的外形。不引入 `fn`、`let`、类型后置这类与 C 外形不同的写法。
- **对齐 C23。** 关键字、字面量和标准类型语义向 C23 对齐，例如 `bool`、`true`、`false`、`static_assert`、`alignof`、`offsetof` 和 `unreachable()`。函数属性写在声明前，例如 `#attr[noreturn]`。
- **收紧语义。** 编译器只报错误，不输出警告。能在编译期判定的问题直接报错，例如未被引用的私有定义。编译期检查会按计划逐步延伸到数据操作。
- **显式而非禁止。** 裸指针、指针算术、`volatile`、`union`、`void *`、手动内存管理和对象布局控制都保留。危险操作仍然可以写，但要显式写出意图。
- **不编译 C 源码。** CCX 不是 C 编译器。C 代码由其他 C 编译器编成对象，CCX 通过 `extern "C"` 声明和链接使用它。

## 主要特性

- **模块。** 每个源文件声明一个模块，用 `import ... as` 导入，用 `export` 公开名称。源码不接受 `#include`、`#define`、`#if` 等预处理指令。
- **结构体方法。** `impl` 块为结构体添加方法。点调用和箭头调用都只求值接收者一次。方法参与名称查找和链接，不改变对象布局。
- **受管堆与借用。** `heap` 分配堆对象，最后一份拥有型引用释放时自动清理。`weak heap` 观察对象，`span` 借用数组和堆数据并检查下标，`foreach` 逐个借用元素。详见[受管堆与借用](/reference/heap/)。
- **目标配置。** `#config[target.os == "linux"]` 按输出目标选择导入，`target.layout`、`target.linux` 提供与目标相关的常量。
- **直接生成机器码。** 目标包描述指令编码、选指、ABI 和重定位。编译不调用外部汇编器或链接器，内置链接器直接输出 ELF、Mach-O、PE 或 Wasm 模块。
- **与 C 对象链接。** 内置链接器可以链接 Clang 生成的 ELF、Mach-O 和 COFF 对象，支持范围见各平台页面。
- **文本 IR。** CCX 模块和文本 IR 进入同一个验证器和后端。`-O1` 提供 SSA 常量传播、死代码清理和局部标量提升。
- **构建清单与缓存。** 多模块程序用构建清单描述，由 `ccx build` 构建，并按接口摘要缓存已解析的接口和对象。
- **测试。** `ccx test` 运行 `#test` 原生单元测试和 `#mutate` IR 变异测试，并能生成原生行和分支覆盖率。
- **可自举。** 三个 Linux 目标和两个 macOS 目标都能从种子连续重建三代编译器，第二代和第三代逐字节一致。自举只需要种子、源码、目标描述和构建清单，构建期间不启动外部编译器、汇编器或链接器。

## 输出平台

同一个编译器可以为下面全部 8 个目标生成产物。发布包附带全部目标描述，安装后即可交叉编译。

| 输出 | 目标 |
| --- | --- |
| Linux 静态 ELF | `riscv64-linux-lp64`、`aarch64-linux-lp64`、`x86-64-linux-lp64` |
| macOS Mach-O | `aarch64-macos-lp64`、`x86-64-macos-lp64` |
| Windows x64 COFF 对象与 PE32+ 命令行程序 | `x86-64-windows-llp64` |
| RV64 裸机 ELF | `riscv64-none-lp64` |
| WebAssembly Core 1.0 | `wasm32-none` |

各目标的验证方式、数据模型和限制见[支持的目标](/targets/support/)。

## 项目状态

CCX 处于 0.x 阶段。首个正式版本 0.1.0 于 2026-12-08 发布，`main` 分支当前是开发版 0.2.0-dev。本站描述 `main` 的行为。

- 1.0 之前不承诺兼容。每个 MINOR 版本都可以加入不兼容的变更，例如让此前接受的写法报错。PATCH 版本只包含修复。
- 已退役的写法报错时会指出新写法，例如 `_Bool was replaced by bool`。各版本的不兼容变更和迁移方法见[不兼容变更与迁移](/project/breaking-changes/)。
- 已发布版本的变更见[更新记录](/project/changelog/)，语言的后续安排见[路线图](/project/roadmap/)。

CCX 采用 Apache License 2.0 许可，源码在 [ccx-lang/ccx](https://github.com/ccx-lang/ccx)。

## 下一步

- [安装](/start/install/)：一键安装发布版，或从源码构建。
- [快速上手](/start/quick-start/)：编译并运行第一个程序，再交叉编译到其他目标。
- [给 C 程序员](/start/for-c-programmers/)：对照 CCX 与 C 的异同。
- [语言指南](/guide/first-module/)：按顺序学习模块、类型、方法和构建清单。
