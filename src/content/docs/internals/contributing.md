---
title: 参与开发
description: CCX 的开发流程概览：功能分支与 PR、本地门禁、提交标题、变更片段和 CI 任务。
sources:
  - AGENTS.md
  - DESIGN.md#开发门禁
  - DESIGN.md#github-合并门禁
  - tests/CI.md
  - RELEASE.md#变更记录
  - .github/workflows/ci.yml
sourceCommit: befacc2
---

本页概述向 ccx 仓库贡献改动的流程。完整规则以仓库中的文档为准：

| 文档 | 内容 |
| --- | --- |
| [AGENTS.md](https://github.com/ccx-lang/ccx/blob/main/AGENTS.md) | 协作指南：实现约束、契约与回归防护、提交格式、提交门禁、推送与 PR |
| [DESIGN.md 的开发门禁](https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#开发门禁) | `make quality` 的环境要求、各项检查和报告目录 |
| [DESIGN.md 的 GitHub 合并门禁](https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#github-合并门禁) | 合并到 `main` 所需的检查和审批 |
| [tests/CI.md](https://github.com/ccx-lang/ccx/blob/main/tests/CI.md) | CI 测试矩阵、测试目录和检查的放置规则 |
| [RELEASE.md](https://github.com/ccx-lang/ccx/blob/main/RELEASE.md) | 版本号、变更片段格式和发布流程 |

## 开发流程

1. 从 `main` 创建功能分支。每项改动经 PR 合入 `main`。
2. 首个可评审的提交通过 `make quality` 后推送，随即创建目标为 `main` 的草稿 PR。
3. 每个提交先通过本地门禁。不必每个提交都推送，CI 只验证推送时分支的最新提交与 `main` 合并后的结果。
4. CI 失败时用 `gh run view RUN_ID --log-failed` 查看失败步骤，修正属于此前某个提交时用 `git commit --fixup=COMMIT` 记录。
5. 标记为可评审前用 autosquash 整理提交，并为每个改写后的提交重跑门禁。开始评审后，修正以新提交推送。
6. CI 通过且维护者批准后合并。仓库只允许 merge commit 和 squash merge，合并时保留标题中的 PR 编号。

PR 标题沿用提交标题格式，正文用英文说明改动内容、原因和实际验证结果。

## 本地检查

| 命令 | 用途 |
| --- | --- |
| `make` | 构建宿主版 `./ccx`。需要带固定历史提交的完整克隆，见[自举](/internals/bootstrap/)。 |
| `make check` | 日常验证：编译、编码、对象互操作和优化回归。原生单测默认只运行基线、测试框架行为和变异冒烟，设置 `CCX_NATIVE_SCOPE=full` 时也运行变异得分。 |
| `make quality` | 完整开发门禁，每次创建提交前必须对拟提交内容运行并通过。 |

`make quality` 包括 CCX 单元测试、原生单元测试与 IR 变异测试、RV64 Linux 执行回归、RV64 `virt` 的 QEMU 系统执行回归、Wasm 独立验证与执行回归、IR 指令回归、Clang 结构体布局对拍、LLVM 行与分支覆盖率、默认 20,000 次输入的 libFuzzer 与 ASan/UBSan，以及预定义的源码变异测试。它需要 Python 3.8+、含 `clang`、libFuzzer、ASan、UBSan、`llvm-cov`、`llvm-profdata` 和 `llvm-objcopy` 的 LLVM，能运行 RV64 Linux ELF 的环境（例如 `qemu-riscv64`）、`qemu-system-riscv64`，以及 `wasm-tools` 或 WABT 和 Node.js。

门禁按被测内容的 git tree 记录通过结果。执行 `git config core.hooksPath tools/hooks` 后，没有通过记录的暂存内容无法提交。相对 HEAD 只改动 Markdown 的提交不需要运行门禁，其中改动的变更片段由钩子校验。在隔离环境运行门禁时，从拟提交的 git tree 导出到干净目录，并核对两端的树哈希。

本地门禁只在宿主目标上运行原生单测，不含五个目标的三代自举，这两项由 PR 的 CI 补齐。

## 提交标题

标题格式为 `type(scope): Summary`，摘要用英文祈使句，以大写动词开头，句末不加句号，整条标题最多 72 个字符。公开接口有不兼容变化时写 `type(scope)!: Summary`，并在尾注 `BREAKING CHANGE:` 中说明受影响的用法与迁移方式。

| `type` | 目的 |
| --- | --- |
| `feat`、`fix`、`refactor`、`perf` | 增加功能、修正错误、调整结构、改善性能 |
| `test`、`docs` | 测试与语料、文档与协作规范 |
| `build`、`ci`、`chore`、`revert` | 构建系统、CI 工作流、仓库维护、撤销提交 |

`scope` 按主要行为归属选择，例如 `frontend`、`ir`、`opt`、`codegen`、`linker`、`targets`、`cli`、`driver`、`runtime`、`testing`、`coverage`、`quality`、`bootstrap`、`ci`、`release`、`repo`。各范围的职责见 [AGENTS.md](https://github.com/ccx-lang/ccx/blob/main/AGENTS.md#提交格式与规范)。

每次提交集中处理一个可独立验证的目的，带上相应的测试和文档。改动跨过组件边界时，先列出边界上必须保留的行为，再用能检出旧错误的测试直接验证。AGENTS.md 的“契约与回归防护”另列出受管堆的专项要求，涉及句柄表的复用与缩容、受管赋值的求值顺序、堆初始化、下标范围推断、性能比较和宿主 C 投影，见[受管堆运行时](/internals/managed-heap/)。

## 变更片段

普通 PR 在 `changes/` 下新增一个 Markdown 片段，用中文按 `- 部分 | 类型 | 内容` 记录面向使用者的改动，一个 PR 可以写多行，并保留目标分支已有的全部片段。PR 编号和合并日期由发布工具从合并提交取得，不用手填。

```text
- 测试框架 | 修复 | 测试时限从测试程序写下启动记录时算起，新增 `--start-timeout-ms` 限制启动。
- 开发流程 | 改进 | 只改动 Markdown 文件的提交不再需要运行门禁。
```

部分取 `语言`、`IR 与优化`、`代码生成`、`对象与链接`、`运行时`、`构建驱动`、`测试框架`、`自举`、`开发流程`、`文档` 之一，类型取 `新增`、`改进`、`修复`、`移除`、`不兼容` 之一。提交前可以用 `python3 tools/changelog.py check --base origin/main` 检查。发布时片段汇总为[更新记录](/project/changelog/)。

## CI 任务

每次推送后，CI 验证分支最新提交与 `main` 合并后的结果。与 `main` 冲突的 PR 不会触发 CI。

| 任务 | 内容 |
| --- | --- |
| Change record | 校验 PR 的变更片段，发布分支另验版本和发布说明 |
| Linux quality | AArch64 Ubuntu 上的完整 `make quality`，RV64 与 x86-64 产物经 QEMU 用户态运行 |
| macOS check | 两个 Mach-O 目标的 `make check`，以完整范围运行原生单测，x86-64 经 Rosetta 运行 |
| Windows x64 PE execution | 运行 Linux 任务交叉生成的 PE 回归程序，包括受管堆的自定义分配器夹具 |
| Bootstrap | 三个 Linux 目标和两个 macOS 目标从种子三代重建，比较 Stage 2 与 Stage 3，检查进程边界、产物依赖和两代语义，比较宿主版与 Stage 3 的输出语料 |
| Release rehearsal | 自举和输出比对通过后打包五个 Stage 3，并在对应平台验证归档 |

受管堆的检查分布在以下任务中：

| 任务 | 受管堆检查 |
| --- | --- |
| Linux quality | `make quality` 中的 `check.sh` 在三个 Linux 目标上以 `-O0` 和 `-O1` 执行自定义分配器夹具，并用 Clang 编译运行该夹具的宿主 C 投影，核对引用复制、观察引用失效和实际释放顺序。RV64 `virt` 的 QEMU 系统回归运行同一夹具，Wasm 回归检查数组视图的 32 位布局与越界陷入 |
| macOS check | `check.sh` 在 ARM64 和 Rosetta 的 x86-64 上执行受管堆用例，对拍 CCX 原生程序与 Clang 编译的宿主 C，包括清理顺序、越界信号和 C 聚合 ABI |
| Windows x64 PE execution | 运行同一夹具生成的 `managed-heap` 程序，退出状态须为 42 |

句柄表的原生单测 `tests/native/support/managed_heap.ccx` 随 `native_test.sh` 在运行原生单测的各任务中执行。

每项检查按它依赖的对象确定运行位置：只依赖源码和测试的检查运行一次，依赖某个编译器二进制、宿主系统或目标平台的检查在每个对应的二进制、系统或平台上各运行一次。新增、移动或删除检查时，按 [tests/CI.md](https://github.com/ccx-lang/ccx/blob/main/tests/CI.md#检查分类与放置) 确定它的位置，不得减少原有覆盖。

## 发布

版本号、tag 和发布步骤见 [RELEASE.md](https://github.com/ccx-lang/ccx/blob/main/RELEASE.md)。AI 工具和维护者都可以准备发布 PR，合并发布 PR、创建和推送 tag 只由维护者完成。
