---
title: 支持的目标
description: CCX 的 8 个目标的输出格式、平台属性、数据模型、验证级别，以及发布包覆盖的宿主平台。
sources:
  - README.md
  - targets/
  - LANGUAGE.md#目标配置
  - LANGUAGE.md#webassembly
  - AGENTS.md#项目目标与当前状态
  - tests/CI.md#检查分类与放置
  - tests/CI.md#当前任务矩阵
  - DESIGN.md#零依赖与自举
  - DESIGN.md#windows-x64-coff
  - RELEASE.md#范围
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md
sourceCommit: befacc2
---

CCX 支持 8 个目标。每个目标由一个目标描述文件 `ID.target` 定义，`--target=ID` 选择目标。同一个编译器可以为全部目标生成产物，与编译器运行在哪个宿主上无关。

## 目标一览

`target.os`、`target.arch` 和 `target.abi` 是目标描述中 `platform` 声明的三个值，供 `#config` 条件比较，见[目标配置](/reference/config/)。

| 目标 ID | 输出格式 | `target.os` | `target.arch` | `target.abi` | 验证级别 |
| --- | --- | --- | --- | --- | --- |
| `riscv64-linux-lp64` | Linux 静态 ELF | `linux` | `riscv64` | `lp64` | 三代自举 |
| `aarch64-linux-lp64` | Linux 静态 ELF | `linux` | `aarch64` | `aapcs64` | 三代自举 |
| `x86-64-linux-lp64` | Linux 静态 ELF | `linux` | `x86_64` | `sysv` | 三代自举 |
| `aarch64-macos-lp64` | 签名的 Mach-O | `macos` | `aarch64` | `darwin` | 三代自举 |
| `x86-64-macos-lp64` | 签名的 Mach-O | `macos` | `x86_64` | `darwin` | 三代自举 |
| `x86-64-windows-llp64` | COFF 对象与 PE32+ 命令行程序 | `windows` | `x86_64` | `win64` | 生成并执行回归 |
| `riscv64-none-lp64` | 固定地址的裸机 ELF | `none` | `riscv64` | `lp64` | 生成并执行回归 |
| `wasm32-none` | WebAssembly Core 1.0 模块 | `none` | `wasm32` | `ilp32` | 生成并执行回归 |

除 Wasm 外，各目标都能用 `--emit=obj` 生成对应格式的可重定位对象。Wasm 对象是 CCX 自己的格式，见 [WebAssembly](/targets/wasm/)。

## 验证级别

**三代自举。** 编译器在该目标上运行，从种子连续重建三代，第二代与第三代逐字节一致。CI 检查构建期间编译器没有启动其他进程，产物的格式、依赖和签名符合平台约定，并用两代编译器分别编译、运行示例和错误输入。第三代编译器为固定语料生成的产物须与同一 runner 上的宿主版逐字节一致。各任务另外运行的回归脚本和原生单元测试见 [CI 测试矩阵](https://github.com/ccx-lang/ccx/blob/main/tests/CI.md)。

- 三个 Linux 目标在 Linux runner 上自举，RV64 的各代编译器经 binfmt_misc 注册的 QEMU 运行。
- `x86-64-macos-lp64` 在 Intel runner 上和 Apple Silicon 的 Rosetta 上各自举一次。

**生成并执行回归。** 编译器本身不在该目标上运行。它在其他宿主上交叉生成回归程序，再到目标平台或模拟器上执行并检查结果。

| 目标 | 执行方式 |
| --- | --- |
| `x86-64-windows-llp64` | Linux 任务生成回归程序，CI 的 Windows x64 runner 运行它们并检查退出状态。COFF 对象另与 `lld-link` 和 Clang 对象对拍。 |
| `riscv64-none-lp64` | 为 QEMU `virt` 板生成镜像，用 QEMU 系统模式启动，检查串口输出和退出状态。 |
| `wasm32-none` | 用 `wasm-tools` 或 `wasm-validate` 验证模块，用 Node.js 实例化并调用导出函数。 |

自举任务还比较两代编译器生成的裸机 ELF 和 Wasm 模块。各平台第三代编译器为全部目标生成的语料逐字节相同，因此产物正确性只需在一处核对。

## 受管堆

`heap` 和 `weak heap` 需要构建清单链接受管堆运行时和一个分配器。只用 `span` 借用普通数组的程序不需要它们。语言规则见[受管堆与借用](/reference/heap/)，清单写法见[构建清单](/tools/build-manifest/)。

| 目标 | 分配器 | 清零模块 | CI 验证 |
| --- | --- | --- | --- |
| 两个 macOS 目标 | 仓库提供的 `runtime.heap_hosted`，调用 libSystem | `runtime/heap_clear_darwin.ccx` | 原生程序与 Clang 编译的宿主 C 对拍 |
| 三个 Linux 目标 | 清单提供 | `runtime/heap_clear.ccx` | 执行自定义分配器夹具 |
| `x86-64-windows-llp64` | 清单提供 | `runtime/heap_clear.ccx` | Windows runner 执行同一夹具 |
| `riscv64-none-lp64` | 清单提供 | `runtime/heap_clear.ccx` | QEMU `virt` 执行同一夹具 |
| `wasm32-none` | 暂不支持 | | 检查数组视图的 32 位布局和越界陷入 |

WebAssembly 目前只能在函数内用 `span` 借用普通数组，`span` 形参和堆运行时受当前后端的限制，见 [WebAssembly](/targets/wasm/)。

## 数据模型

| 目标 | 数据模型 | `long` | 指针 | `char` |
| --- | --- | --- | --- | --- |
| `riscv64-linux-lp64`、`riscv64-none-lp64` | LP64 | 8 字节 | 8 字节 | 无符号 |
| `aarch64-linux-lp64` | LP64 | 8 字节 | 8 字节 | 无符号 |
| `x86-64-linux-lp64` | LP64 | 8 字节 | 8 字节 | 有符号 |
| `aarch64-macos-lp64`、`x86-64-macos-lp64` | LP64 | 8 字节 | 8 字节 | 有符号 |
| `x86-64-windows-llp64` | LLP64 | 4 字节 | 8 字节 | 有符号 |
| `wasm32-none` | ILP32 | 4 字节 | 4 字节 | 有符号 |

所有目标都是小端。`int` 占 4 字节，`long long` 占 8 字节。`target.layout` 提供 `CHAR_BIT`、`CHAR_MIN` 和 `CHAR_MAX`。

## 发布包覆盖的宿主

发布包提供 5 个宿主平台的编译器，每个包都附带全部 8 个目标的描述。

| 发布包 | 宿主平台 |
| --- | --- |
| `ccx-x86-64-linux-lp64.tar.gz` | x86-64 Linux |
| `ccx-aarch64-linux-lp64.tar.gz` | AArch64 Linux |
| `ccx-riscv64-linux-lp64.tar.gz` | RV64 Linux |
| `ccx-aarch64-macos-lp64.tar.gz` | Apple Silicon macOS 11.0 及以上 |
| `ccx-x86-64-macos-lp64.tar.gz` | Intel macOS 11.0 及以上 |

Linux 包中的编译器是静态程序，不依赖动态链接器和共享库。macOS 包中的编译器只依赖系统的 `dyld` 和 `libSystem`。暂不提供 Windows 宿主的包。安装方法见[安装](/start/install/)。

## 各平台说明

- [Linux](/targets/linux/)：静态 ELF，在 QEMU 用户态运行其他架构的产物。
- [macOS](/targets/macos/)：签名的 Mach-O，`libSystem` 导入，x86-64 经 Rosetta 运行。
- [Windows x64](/targets/windows/)：COFF 对象与 PE32+ 命令行程序。
- [RV64 裸机](/targets/bare-metal/)：启动代码、内存布局和 QEMU `virt` 示例。
- [WebAssembly](/targets/wasm/)：导出、线性内存和当前支持范围。
- [平台库导入清单](/targets/import-libraries/)：为 macOS 和 Windows 程序声明平台库符号。

目标描述的格式见[目标描述文件](/internals/target-description/)。
