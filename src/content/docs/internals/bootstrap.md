---
title: 自举
description: CCX 的零依赖自举：种子与三代重建、Linux 与 macOS 的验证工具、过渡种子和迁移验收。
sources:
  - DESIGN.md#零依赖与自举
  - DESIGN.md#macos-自举
  - DESIGN.md#开发门禁
  - EVOLUTION.md#过渡种子记录
  - AGENTS.md#自举流程与迁移验收
  - LANGUAGE_PLAN.md#推出方式
  - tests/CI.md
sourceCommit: befacc2
---

CCX 用自身编译自身。三个 Linux 目标（RV64、AArch64、x86-64）和两个 macOS 目标（ARM64、x86-64）都能从种子连续重建三代，Stage 2 与 Stage 3 字节一致。本页命令在 ccx 仓库根目录运行。

## 依赖边界

静态 Linux 自举的依赖边界设在 Linux 进程接口。编译器、目标描述解析器、机器码编码器、静态链接器和最小运行时都在仓库内。构建驱动由编译器自身读取项目清单，编译并链接各模块。

自举和日常构建的输入只有四样：种子可执行文件、源码、目标描述和构建清单。运行时静态编入产物，提供文件操作、内存分配、字节操作和需要的软件算术辅助。各目标的启动代码和系统调用入口由同一个编码器读取目标描述中的指令序列生成。

macOS 的进程运行依赖系统自带的 `dyld` 和 `libSystem`，其余边界与 Linux 相同。

编译器主体只调用项目定义的宿主接口，由宿主版或 Linux 自带的运行时实现。因此首次建种时，宿主版可以交叉生成 Linux 静态种子，静态种子也能用相同流程生成下一代。

## 种子与三代重建

| 阶段 | 操作 |
| --- | --- |
| Seed | 首次用已有 C 工具链构建宿主版，再用宿主版生成静态种子。种子附源码版本、构建参数和摘要。 |
| Stage 1 | 在目标平台上运行种子，编译并链接仓库源码及运行时。 |
| Stage 2 | 运行 Stage 1，使用相同的源码、描述和参数再构建一遍。 |
| Stage 3 | 运行 Stage 2 重建，比较 Stage 2 与 Stage 3 的字节，并让两者运行同一语义及跨目标测试集。 |

字节一致性检验自举的固定点，语言语义另由回归用例验证。内置链接器使用稳定的符号与节排序，这是字节一致的前提。

### 宿主版与种子

`make` 构建宿主版。宿主构建先按 `Makefile` 中 `HOST_VIEW_REVISIONS` 固定的历史提交逐个构建宿主 C 投影工具，再用它把当前源码投影为 C，交给宿主 C 工具链编译。因此宿主构建需要带这些历史提交的完整克隆，GitHub 生成的源码归档不能单独用于构建。采用 squash 合并时，固定的提交必须能从合并后的 `main` 历史取得。只有源码快照的开发环境可以用 `HOST_VIEW_CCX` 指定对应的宿主工具。

构建清单记录模块、入口、目标包和输出，各阶段只改变负责执行构建的编译器文件。

| 清单 | 用途 |
| --- | --- |
| [`bootstrap.ccx`](https://github.com/ccx-lang/ccx/blob/main/bootstrap.ccx) | Linux 静态自举。用 `module` 登记全部自举源码，`entry ccx.main` 指定编译器入口，`link` 列出 C ABI 函数的实现模块。默认构建 RV64 Linux，可用 `--target-file` 覆写为 AArch64 或 x86-64 Linux。 |
| [`bootstrap-macos.ccx`](https://github.com/ccx-lang/ccx/blob/main/bootstrap-macos.ccx) | macOS 自举，选择 Darwin 运行时模块。 |

## Linux 自举

在仓库根目录准备种子，只有首次需要宿主 C 工具链：

```sh
make
mkdir -p build/bootstrap
./ccx build bootstrap.ccx -o build/bootstrap/ccx-seed
```

在 RV64 Linux 上用种子逐代重建：

```sh
build/bootstrap/ccx-seed build bootstrap.ccx -o build/bootstrap/ccx-stage1
build/bootstrap/ccx-stage1 build bootstrap.ccx -o build/bootstrap/ccx-stage2
build/bootstrap/ccx-stage2 build bootstrap.ccx -o build/bootstrap/ccx-stage3
cmp build/bootstrap/ccx-stage2 build/bootstrap/ccx-stage3
```

为种子和各阶段加上 `--target-file=targets/aarch64-linux-lp64.target` 或 `--target-file=targets/x86-64-linux-lp64.target`，可以用同一份清单自举另外两个目标。

### Linux 自举验证工具

[`tools/bootstrap_linux.py`](https://github.com/ccx-lang/ccx/blob/main/tools/bootstrap_linux.py) 在对应的 Linux 环境执行三代构建，RV64 可经 binfmt_misc 注册的 QEMU 运行：

- 每代以空 `PATH` 运行，`strace` 记录执行的程序，只允许出现该代编译器本身。
- 检查各代 ELF 的机器类型和程序头，确认没有动态解释器和动态段，并比较 Stage 2 与 Stage 3。
- 两代编译器分别构建并运行单文件模块、文本 IR 和模块清单示例，核对三类非法输入的诊断位置与原因，并比较两代生成的裸机 ELF 和 Wasm 模块。
- `--compare-with` 要求 Stage 2 与指定的编译器字节一致，CI 用它比较宿主版交叉生成的种子。
- `bootstrap.log` 记录平台、种子与各输入文件的 SHA-256、所在提交、本地改动和各代摘要。

```sh
python3 tools/bootstrap_linux.py build/bootstrap/ccx-seed build/bootstrap/rv64

./ccx build bootstrap.ccx --target-file=targets/x86-64-linux-lp64.target -o build/bootstrap/ccx-x86-seed
python3 tools/bootstrap_linux.py build/bootstrap/ccx-x86-seed build/bootstrap/x86-64 \
  --target x86-64-linux-lp64 --compare-with build/bootstrap/ccx-x86-seed
```

Docker Desktop 的 Rosetta 在同一进程中重复执行 x86-64 映像，因此进程追踪中同一编译器可能出现多次。

## macOS 自举

由支持 Mach-O 链接的 CCX 生成种子，之后只用种子和仓库输入执行三个构建阶段。

```sh
./ccx build bootstrap-macos.ccx -o build/ccx-macos-seed
python3 tools/bootstrap_macos.py build/ccx-macos-seed build/bootstrap-macos

./ccx build bootstrap-macos.ccx --target-file=targets/x86-64-macos-lp64.target -o build/ccx-macos-x86-seed
python3 tools/bootstrap_macos.py build/ccx-macos-x86-seed build/bootstrap-macos-x86 \
  --target x86-64-macos-lp64
```

[`tools/bootstrap_macos.py`](https://github.com/ccx-lang/ccx/blob/main/tools/bootstrap_macos.py) 的检查：

- 执行每代编译器前注册 Darwin 进程事件，记录执行、创建进程和退出，编译器不得创建或执行其他进程。
- 比较 Stage 2 与 Stage 3 的原始字节。
- 两代分别检查签名和动态依赖，并像 Linux 工具一样运行单文件模块、文本 IR、模块清单示例和错误输入的诊断。
- 两代字节一致，因此完整回归只用 Stage 3 运行一次，包括编码、Mach-O、ELF 互操作、COFF、PE、优化回归和原生单元测试。原生单测的目标和范围取自 `CCX_NATIVE_TARGET` 与 `CCX_NATIVE_SCOPE`。
- 每步命令和耗时输出到标准输出，详细记录写入 `bootstrap.log`，开头记录平台、种子与各输入文件的 SHA-256、目标、构建参数、所在提交及工作区的本地改动。

已在 Apple Silicon 上的 macOS 15.7.2 验证 ARM64 原生运行和 x86-64 的 Rosetta 转译。验证 x86-64 时使用对应架构的种子，两个目标的最低部署版本均为 11.0。

## 过渡种子

新增语法、目标 DSL 或对象约定超出种子的能力时，先用旧种子能处理的源码构建过渡种子，再用过渡种子构建新源码。每一跳记录提交、命令和摘要。

一次过渡的命令形如下面四跳。第一条命令在旧源码目录运行，后续三跳在新源码目录用同一目标和清单执行，各路径为绝对路径：

```sh
env PATH= "$old_seed" build "$manifest" --target-file="targets/$target.target" -o "$transition"
env PATH= "$transition" build "$manifest" --target-file="targets/$target.target" -o "$out/ccx-stage1"
env PATH= "$out/ccx-stage1" build "$manifest" --target-file="targets/$target.target" -o "$out/ccx-stage2"
env PATH= "$out/ccx-stage2" build "$manifest" --target-file="targets/$target.target" -o "$out/ccx-stage3"
cmp "$out/ccx-stage2" "$out/ccx-stage3"
```

已记录的过渡：

| 原因 | 过渡方式 | 记录 |
| --- | --- | --- |
| 编译器和运行时迁移到模块 | 用 `8330b1f` 构建过渡种子，在 AArch64 Linux 上经十跳到 `1135509`，三个架构各自连续重建三代 | [EVOLUTION.md](https://github.com/ccx-lang/ccx/blob/main/EVOLUTION.md#过渡种子记录) |
| 引入接口缓存 | 用 `1135509` 的种子构建 `7753bca`，再生成 `5e4b4f8` 的三目标静态种子 | 同上 |
| 编译器源码开始使用 `impl` | 宿主构建把 `3830f44` 纳入固定种子链，静态种子直接编译 | 同上 |
| 原生覆盖率 | 从 `bfd5036` 依次构建 `5920c8e`、`04c7481` 和含 `--coverage-map` 的编译器 | 同上 |
| 平台库导入清单拆分 | macOS 过渡种子使用当前源码和 `c473151` 的目标描述 | [FREESTANDING_WASM_PLAN.md](https://github.com/ccx-lang/ccx/blob/main/FREESTANDING_WASM_PLAN.md#平台库拆分验收记录) |
| PE 链接器超出 128 个记录类型 | 用 `d1fad4a` 的源码，只把 `C_RECORDS` 提高到 160，五个目标各建过渡种子 | [DESIGN.md](https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#零依赖与自举) |
| 命令行解析拆分后 C 类型数超过 1024 | 用 `9c9abd0` 的源码，只把 `C_TYPES` 改为 1536 | 同上 |

语言写法的迁移另有一条规则：迁移使宿主种子直接读取的模块用上当前种子无法识别的语法时，把支持该语法的历史提交加入 `HOST_VIEW_REVISIONS`，例如引入 `#attr[noreturn]` 的 `132873d`。由候选编译器读取的模块可以随前端一起迁移。

## 自举验收流程

1. 在源码根目录固定提交、架构、种子 SHA-256、目标包及其引用文件、运行时清单和构建参数。选用能接受该版本源码与目标描述的已验收种子，需要时先建过渡种子。
2. 以干净的输出目录从种子生成 Stage 1，用 Stage 1 生成 Stage 2，再用 Stage 2 生成 Stage 3。三个阶段使用相同的源码、清单、目标包和构建参数，独立重建验收使用冷构建。
3. 用 `cmp` 比较 Stage 2 和 Stage 3 的原始字节，记录两代 SHA-256。用两代分别执行单文件模块、模块清单和文本 IR 的正反例，覆盖同目标运行与跨目标生成。运行时改动另测启动参数、退出状态、文件读写、内存和缓存。缓存改动单独验证冷暖构建产物一致，以及目标或接口改变时失效。
4. 对独立重建记录进程追踪，核对构建未调用编译器、汇编器、链接器、签名器或宿主 C 投影等外部构建步骤。Linux 用 ELF 程序头和动态段验证产物没有动态解释器和共享库依赖。macOS 验证 Mach-O 装载、签名及系统 `dyld`、`libSystem` 依赖。

迁移时按改动内容核对：

| 迁移内容 | 必须核对的项目 |
| --- | --- |
| 语言语法、模块与公共 ABI | 自举清单所用的真实源码、导入和导出声明、跨文件调用、数据布局、宿主验证用的投影及过渡种子。 |
| 目标描述、IR、机器码与对象格式 | 目标包及共享规则、模块与文本 IR 的共同入口、指令和重定位黄金字节、链接错误、对象和缓存的目标兼容性。通用改动覆盖已有三个 Linux 目标。 |
| 平台运行时与链接 | 对应入口和运行时模块纳入自举清单，文件、内存、诊断及进程接口可运行，最终产物的格式、依赖和签名符合目标约定。 |
| 构建驱动与门禁 | 同步自举清单、宿主构建和测试入口。使用重建的候选编译器验证语义回归，保留完整开发门禁与独立重建记录。 |

## CI 中的自举

每次推送 PR 后，CI 的 Bootstrap 工作流用宿主版交叉生成的种子，对三个 Linux 目标和两个 macOS 目标各做一次三代重建，x86-64 macOS 在 Intel runner 和 Rosetta 上各一次。各任务比较 Stage 2 与 Stage 3，检查进程边界、产物依赖和两代语义，并让宿主版与 Stage 3 为全部目标编译同一组输出语料，要求逐字节一致。汇总任务要求各任务的语料相同。

CI 验证的是当前源码能够自我重建。固定种子的迁移、过渡种子和独立重建记录不在 CI 中，按上文流程在对应环境执行并记录。任务的平台和内容见[参与开发](/internals/contributing/)和 [CI 测试矩阵](https://github.com/ccx-lang/ccx/blob/main/tests/CI.md)。
