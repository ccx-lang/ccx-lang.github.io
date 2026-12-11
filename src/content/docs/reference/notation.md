---
title: 记法说明
description: 语言参考覆盖的范围、页面组织、规则措辞和 EBNF 记法约定。
sources:
  - LANGUAGE.md#ccx-语言参考
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#受管堆与借用
sourceCommit: befacc2
---

本页说明语言参考覆盖什么、各页如何分工，以及规则和语法片段的写法。

## 范围

- CCX 以 C 的声明、类型、表达式和语句为基础，加入模块、结构体方法、目标配置以及受管堆与借用。
- 语言参考描述 ccx 仓库 `main` 分支的编译器接受的模块源码，即开发版。已发布版本与开发版的差异见[不兼容变更与迁移](/project/breaking-changes/)。
- 项目按自身源码与运行时的需求实现语言特性，不以完整的 C99 或 C11 为验收目标。参考中没有列出的 C 写法，即使属于标准 C，也可能被拒绝。
- CCX 不编译 C 源码。C 编译器生成的对象按 [C 链接](/reference/c-linkage/)的约定与 CCX 产物链接。
- 语言演进计划中尚未实现的写法不属于本参考。需要提及时标注“计划中”，并链接到[路线图](/project/roadmap/)。

## 页面组织

| 页面 | 内容 |
| --- | --- |
| [源文件与词法](/reference/lexical/) | 源文件、注释、标识符、字面量和指令 |
| [模块与名称](/reference/modules/) | 模块声明、导入、导出、布局公开和私有定义的引用检查 |
| [目标配置](/reference/config/) | `#config` 条件导入和目标模块 |
| [类型](/reference/types/) | 基础类型、派生类型、数据布局和类型转换 |
| [声明与初始化](/reference/declarations/) | 声明形式、存储与链接、初始化和整型常量表达式 |
| [函数与结构体方法](/reference/functions/) | 函数原型与定义、程序入口、`impl` 方法和接收者 |
| [受管堆与借用](/reference/heap/) | `heap` 与 `weak heap` 句柄、`span` 借用、访问检查和清理 |
| [表达式](/reference/expressions/) | 运算符、优先级、求值规则和嵌套上限 |
| [语句](/reference/statements/) | 代码块、选择、循环、`foreach` 和跳转语句 |
| [属性与内建](/reference/attributes/) | `#attr[...]`、`static_assert`、`alignof`、`offsetof`、`unreachable` 和布尔关键字 |
| [C 链接](/reference/c-linkage/) | `extern "C"` 绑定和符号约定 |
| [测试声明](/reference/tests/) | `#test`、`#mutate` 和 `assert` |
| [语法汇总](/reference/grammar/) | 各页 EBNF 片段的汇总 |

## 规则的措辞

- “须”“必须”和“不能”表示约束。违反约束的源码在编译时报错，不生成产物。
- “可以”表示允许的写法。“报错”表示编译失败。
- 编译器不输出警告。一条规则要么报错，要么不存在。
- 诊断写作 `文件:行:列: 消息`，部分消息后附相关的名称。多数错误在第一处停止编译。[私有定义的引用检查](/reference/modules/#私有定义的引用检查)会列出全部不可达的定义。
- 未特别说明时，规则对所有目标相同。依赖数据布局的规则会写明所依据的目标属性，例如 `long` 的宽度和普通 `char` 的符号性。

## 示例

- 示例默认是完整的单文件模块，可以直接交给 `ccx` 编译。只展示片段时，正文会说明它所在的位置。
- 需要多个文件的示例用文件名标出每个文件，并通过构建清单编译，见[构建清单](/tools/build-manifest/)。
- 用到堆分配的示例需要在清单中加入运行时模块，见[构建与运行时](/reference/heap/#构建与运行时)。
- 应报错的示例会写明诊断消息。

单个模块文件可以不写清单。下面的命令为 Apple Silicon macOS 生成可执行文件，其他目标换用对应的目标 ID：

```sh
ccx --target=aarch64-macos-lp64 --emit=exe hello.ccx -o hello
```

## EBNF 记法

语法片段使用 EBNF。

| 写法 | 含义 |
| --- | --- |
| `name = ... ;` | 定义一条规则，以分号结束 |
| `"text"` | 字面记号，按原样出现在源码中 |
| `[ X ]` | `X` 可选 |
| `{ X }` | `X` 重复零次或多次 |
| `X \| Y` | 选择 `X` 或 `Y` |
| `( X )` | 分组 |

```text
module-import = [ configuration ] "import" module-name "as" identifier ";" ;
```

这条规则表示：导入前可以有一行目标配置，然后依次写 `import`、模块名、`as` 和别名，以分号结束。

片段中的 `identifier`、`string-literal`、`expression`、`constant-expression`、`declaration`、`type-specifiers` 和 `declarator` 等名称沿用 C 的语法，含义见相应页面的正文。EBNF 只描述记号的排列。行首、独占一行等版面要求，以及类型和名称的约束，写在正文中。
