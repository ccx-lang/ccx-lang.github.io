---
title: 面向不同目标
description: 为 Linux、macOS、Windows、裸机和 WebAssembly 生成程序，用 `#config` 编写跨目标代码。
sidebar:
  label: 8. 面向不同目标
sources:
  - LANGUAGE.md#目标配置
  - LANGUAGE.md#单个模块文件
  - LANGUAGE.md#webassembly
  - LANGUAGE.md#裸机构建
sourceCommit: befacc2
---

同一个编译器可以为全部 8 个目标生成产物，与它自己运行在哪个宿主上无关。换目标只是换一个 `--target`，源码不用改。需要按目标分岔的代码用 `#config` 表达。

## 目标 ID 与目标包

目标 ID 形如 `架构-平台-ABI`，例如 `aarch64-macos-lp64`、`x86-64-windows-llp64`。每个目标由一个目标描述文件 `ID.target` 定义，里面写着指令编码、ABI、重定位和数据布局——这就是「目标包」。编译器不依赖外部汇编器或链接器。

| 输出 | 目标 ID |
| --- | --- |
| Linux 静态 ELF | `riscv64-linux-lp64`、`aarch64-linux-lp64`、`x86-64-linux-lp64` |
| macOS Mach-O | `aarch64-macos-lp64`、`x86-64-macos-lp64` |
| Windows COFF / PE32+ | `x86-64-windows-llp64` |
| RV64 裸机 ELF | `riscv64-none-lp64` |
| WebAssembly | `wasm32-none` |

`--target=ID` 的查找规则：安装后的编译器（`DIR/bin/ccx` 且存在 `DIR/BUILDINFO`）读自带的 `DIR/lib/ccx/targets/ID.target`；其他位置的编译器读**当前目录**的 `targets/ID.target`。`--target-file=FILE` 用显式路径，不参与查找。细节见[目标查找](/tools/cli/#目标查找)。

## 交叉编译与运行

```sh
ccx --target=x86-64-linux-lp64 --emit=exe hello.ccx -o hello-linux
ccx --target=riscv64-linux-lp64 --emit=exe hello.ccx -o hello-rv64
ccx --target=x86-64-windows-llp64 --emit=exe hello.ccx -o hello.exe
```

生成不等于能运行。各目标的执行方式：

| 目标 | 怎么运行 |
| --- | --- |
| 与本机同架构的 Linux / macOS | 直接运行 |
| 其他架构的 Linux | QEMU 用户态，例如 `qemu-riscv64 hello-rv64` |
| `x86-64-macos-lp64`（Apple Silicon 上） | Rosetta |
| `x86-64-windows-llp64` | Windows x64 机器 |
| `riscv64-none-lp64` | QEMU 系统模式，`virt` 板 |
| `wasm32-none` | Wasm 宿主，例如 Node.js |

Linux 产物是静态 ELF，不依赖动态链接器和共享库，复制到对应架构的 Linux 上即可运行。各目标的验证方式和限制见[支持的目标](/targets/support/)。

## 按目标选择导入

`#config[条件]` 写在导入列表里，独占一行，只作用于紧随其后的那条 `import`：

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

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx build app.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o app-macos
./app-macos; echo $?    # 0
ccx build app.build --target-file="$CCX_TARGETS/x86-64-linux-lp64.target" -o app-linux
```

两条导入共用别名 `platform`，因为条件互斥、同一目标至多启用一个。要点：

- 条件为假时仍检查语法，但**构建不查找该模块**，也不加依赖边。所以条件为假的导入可以指向本次构建中不存在的模块。
- 为 Linux 构建时 `example.platform.macos` 不可达，构建根本不读它。
- 条件用 `target.os`、`target.arch`、`target.abi` 三个属性，与字符串字面量比较 `==` 或 `!=`。支持 `!`、`&&`、`||` 和括号，`!` 优先级最高。
- 字符串按原始字节比较，不处理转义，直接写 `"linux"`。

三个属性取自目标包的 `platform OS ARCH ABI;` 声明。注意它们与目标 ID 的拼写不完全一样：

| 目标 ID | `target.os` | `target.arch` | `target.abi` |
| --- | --- | --- | --- |
| `x86-64-linux-lp64` | `linux` | `x86_64` | `sysv` |
| `aarch64-linux-lp64` | `linux` | `aarch64` | `aapcs64` |
| `aarch64-macos-lp64` | `macos` | `aarch64` | `darwin` |
| `x86-64-windows-llp64` | `windows` | `x86_64` | `win64` |
| `wasm32-none` | `none` | `wasm32` | `ilp32` |

全表见[目标属性](/reference/config/#目标属性)。

## 目标模块

编译器按输出目标提供两个模块，不需要在清单里登记：

| 模块 | 可用目标 | 导出 |
| --- | --- | --- |
| `target.layout` | 全部目标 | `CHAR_BIT`、`CHAR_MIN`、`CHAR_MAX` |
| `target.linux` | 仅 Linux 目标 | 目标描述声明的系统调用号，例如 `SYS_WRITE` |

导出的都是 `int` 常量，可以用在整型常量表达式里。只导入目标模块的单文件可以不用清单直接编译：

```ccx title="config_demo.ccx"
module example.config;

import target.layout as layout;
#config[target.os == "linux"]
import target.linux as linux;

static_assert(layout::CHAR_BIT == 8, "CCX uses 8-bit bytes");

int main(void) {
    return layout::CHAR_MAX - layout::CHAR_MIN == 255 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe config_demo.ccx -o config_demo
./config_demo; echo $?    # 0
ccx --target=riscv64-linux-lp64 --emit=exe config_demo.ccx -o config_rv64
```

两个目标都通过，因为普通 `char` 无论有无符号，`CHAR_MAX - CHAR_MIN` 都是 255。这正是用目标模块表达布局假设的方式——比硬编码 127 或 255 更可靠。

`target.linux` 通常要配 `#config`：在非 Linux 目标上启用它会报错 `target module requires a Linux target`。

## WebAssembly

Wasm 模块没有程序入口，由宿主调用显式导出的函数。`main` 在这里是普通私有函数，导出时写模块限定名：

```sh
ccx --target=wasm32-none --emit=exe --wasm-export=run=example.hello::main hello.ccx -o hello.wasm
node -e 'WebAssembly.instantiate(require("node:fs").readFileSync("hello.wasm")).then(({instance}) => console.log(instance.exports.run()))'
```

Node.js 输出 `42`。用构建清单时改写成 `wasm-export 导出名 符号`，且清单里不能有 `entry`。

当前限制：可以在函数内用 `span` 借用普通数组，但 `span` 形参需要聚合参数支持，堆运行时需要函数指针调用分配器，这些都受后端能力限制。详见 [WebAssembly](/targets/wasm/)。

## 裸机

`riscv64-none-lp64` 没有操作系统，启动代码、内存布局和分配器都要自己提供。生成裸机可执行文件时，四项设置必须同时给出：`runtime`、`startup`、`entry-symbol`、`memory-layout`。它们只能写在清单里（直接编译用同名选项）。

完整的启动代码、内存布局文件和 QEMU `virt` 运行示例见[裸机](/targets/bare-metal/)。

## 常见报错

下面每条都实测过：

| 情形 | 报错 |
| --- | --- |
| 在非 Linux 目标启用 `target.linux` | `target module requires a Linux target: target.linux` |
| 条件里用未知属性 | `unknown target configuration key: endian` |
| 互斥条件没配好，同别名启用两条 | `duplicate import alias: platform` |
| `#config` 后没有紧跟 `import` | `expected token: import` |
| `#config` 与 `import` 写在同一行 | `configuration must occupy its own line` |

## 下一步

- [测试](/guide/testing/)：给跨目标代码写测试。
- [支持的目标](/targets/support/)：各目标的验证方式、限制与堆支持情况。
- [目标配置](/reference/config/)：条件语法与目标模块的完整定义。
