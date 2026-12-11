---
title: 目标配置
description: 用 #config 按输出目标选择导入，以及 target.layout 和 target.linux 目标模块。
sources:
  - LANGUAGE.md#目标配置
  - LANGUAGE.md#单个模块文件
  - src/build.ccx
  - src/target.ccx
sourceCommit: befacc2
---

本页规定 `#config` 条件导入的语法与求值，以及编译器按输出目标提供的目标模块 `target.layout` 和 `target.linux`。

## 条件导入

```text
configuration = "#" "config" "[" condition "]" ;
condition     = conjunction { "||" conjunction } ;
conjunction   = predicate { "&&" predicate } ;
predicate     = "!" predicate | "(" condition ")"
              | "target" "." property ( "==" | "!=" ) string-literal ;
property      = "os" | "arch" | "abi" ;
```

- `#config[条件]` 写在导入列表中，从行首开始并独占一行。它只作用于紧随其后的一条 `import`。
- 条件为真时照常导入。条件为假时仍检查这条导入的语法，但构建不查找该模块，也不添加依赖边。因此条件为假的导入可以指向当前构建中不存在的模块。
- 互斥的导入可以使用同一个别名。条件组合应保证当前目标至多启用其中一个，否则报错 `duplicate import alias`。
- `!` 的优先级最高，其次是 `&&`，最后是 `||`。括号可以改变分组。`!` 和括号合计最多嵌套 31 层，超出时报错 `module configuration nesting limit reached`。
- 条件求值基于输出目标包的 `platform OS ARCH ABI;` 声明。`target.os`、`target.arch` 和 `target.abi` 分别取其中的三个值。
- 字符串值按原始字节与属性值比较，不处理转义序列。使用 `"linux"` 这样的直接拼写。
- 使用其他属性名时报错 `unknown target configuration key`。比较的右侧不是字符串字面量时报错 `configuration requires a string value`。
- `#config` 后没有紧跟 `import`，或与 `import` 写在同一行，都会报错。

下面的程序在 Linux 和 macOS 上导入不同的实现，两个导入共用别名 `platform`：

```ccx title="main.ccx"
module example.main;
#config[target.os == "linux"]
import example.platform.linux as platform;
#config[target.os == "macos"]
import example.platform.macos as platform;

int main(void) {
    return platform::page_size() > 0 ? 0 : 1;
}
```

```ccx title="platform_linux.ccx"
module example.platform.linux;

export int page_size(void) {
    return 4096;
}
```

```ccx title="platform_macos.ccx"
module example.platform.macos;

export int page_size(void) {
    return 16384;
}
```

```text title="app.build"
module example.platform.linux platform_linux.ccx
module example.platform.macos platform_macos.ccx
module example.main main.ccx
entry example.main
```

为 Linux 目标构建时，`example.platform.macos` 不可达，构建不读取它。

## 目标属性

| 目标 ID | `target.os` | `target.arch` | `target.abi` |
| --- | --- | --- | --- |
| `riscv64-linux-lp64` | `linux` | `riscv64` | `lp64` |
| `aarch64-linux-lp64` | `linux` | `aarch64` | `aapcs64` |
| `x86-64-linux-lp64` | `linux` | `x86_64` | `sysv` |
| `aarch64-macos-lp64` | `macos` | `aarch64` | `darwin` |
| `x86-64-macos-lp64` | `macos` | `x86_64` | `darwin` |
| `x86-64-windows-llp64` | `windows` | `x86_64` | `win64` |
| `riscv64-none-lp64` | `none` | `riscv64` | `lp64` |
| `wasm32-none` | `none` | `wasm32` | `ilp32` |

各目标的支持情况见[目标支持](/targets/support/)。

## 目标模块

目标模块由编译器按输出目标提供，不需要在清单中登记。只导入目标模块的单个模块文件可以不写清单直接编译。

| 模块 | 可用目标 | 导出的名称 |
| --- | --- | --- |
| `target.layout` | 全部目标 | `CHAR_BIT`、`CHAR_MIN`、`CHAR_MAX` |
| `target.linux` | Linux 目标 | 目标描述中声明的系统调用号，例如 `SYS_WRITE` |

- 目标模块导出的名称都是 `int` 类型的常量，可以用于整型常量表达式。
- `target.layout` 的 `CHAR_BIT` 为 8。普通 `char` 为有符号时，`CHAR_MIN` 和 `CHAR_MAX` 为 -128 和 127，否则为 0 和 255。
- `target.linux` 只在 `target.os` 为 `linux` 的目标上可用。在其他目标上启用这条导入时报错 `target module requires a Linux target`，因此通常配合 `#config` 使用。

以下片段放在模块声明之后，普通声明之前：

```ccx
module example.config;

import target.layout as layout;
#config[target.os == "linux"]
import target.linux as linux;

static_assert(layout::CHAR_BIT == 8, "CCX uses 8-bit bytes");

int main(void) {
    return layout::CHAR_MAX - layout::CHAR_MIN == 255 ? 0 : 1;
}
```

在 Linux 目标上，这个模块还可以通过 `linux::SYS_WRITE` 等名称取得系统调用号。
