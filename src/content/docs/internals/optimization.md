---
title: IR 优化
description: CCX 的 IR 后处理调度、-O0 与 -O1 策略、局部标量提升和自举性能基准。
sources:
  - DESIGN.md#ir-优化策略
  - DESIGN.md#局部标量提升
  - DESIGN.md#自举性能基准
  - DESIGN.md#webassembly
  - TODO.md#后续能力
sourceCommit: befacc2
---

优化层位于 IR 验证之后、后端之前。模块源码和文本 IR 经同一入口进入优化层，产物再次验证后交给同一后端。本页命令在 ccx 仓库根目录运行。

## 后处理调度

`ir_process` 调度模块级的 IR 后处理。调用方提供有序的 `IRPass` 列表，每个步骤接收同一个可改写的 IR 模块、只读的目标描述和由调用方持有的私有状态。调度器验证初始输入和每一步的产物。某一步生成非法 IR 时，诊断带步骤名和失败位置。

源码与文本 IR 都经 `ir_prepare` 进入调度器。调度实现在 [`src/ir.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/ir.ccx)，优化步骤和 `ir_prepare` 在 [`src/optimize.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/optimize.ccx)。

## 优化策略

| 策略 | 处理 |
| --- | --- |
| `-O0` | 默认策略。验证 IR 后直接进入输出路径。 |
| `-O1` | 依次运行局部标量提升、SSA 常量传播与折叠、常量分支简化、不可达块与无用纯指令清理，随后重新验证 IR。 |

策略在优化层定义为有序的函数级变换列表，单文件模块、文本 IR 和模块清单构建共用同一份定义。

`-O1` 保持以下语义：

- 以明确的整数宽度处理环绕、位运算、比较、合法位移和整数转换。
- 保留可达的调用、具有内存副作用的访问，以及可能触发异常的整数除法或取余。
- 删去不可达块时，仍被引用的栈对象移到入口块，保留其大小与对齐。
- 常量传播只使用 SSA 指令产生的常量。

```sh
mkdir -p build
./ccx -O1 --emit=ir tests/language/compile.ccx -o build/optimized.ir
./ccx -O1 --emit=exe tests/language/compile.ccx -o build/optimized
./ccx build bootstrap.ccx -O1 -o build/ccx-optimized
```

`--emit=ir` 输出所选策略处理后的 IR，可以重新读入。`-O1` 用于有 IR 的入口，包括生成对象与可执行文件。纯对象链接和宿主 C 投影拒绝 `-O1`，分别报：

```text
ccx: optimization requires module or IR input
MANIFEST: optimization requires machine code build output
```

其中 `MANIFEST` 是 `ccx build ... --emit=host-c` 读取的清单路径。

模块缓存键包含优化策略。Linux 覆盖率构建可同时启用 `-O1`，可达的探针保留，映射继续记录原始的插桩位置。回归用例在 [`tests/optimize.sh`](https://github.com/ccx-lang/ccx/blob/main/tests/optimize.sh)。

WebAssembly 目标是例外：前端生成的可提升栈槽在 `-O0` 下也会转为 SSA 值，`-O1` 另外执行上述常规优化。

## 局部标量提升

优化器检查局部栈槽的所有可达用途。栈槽满足以下条件时，用 SSA 值替换对它的读写：

- 所有读写都是同一类型的全宽 `i32`、`i64` 或指针访问；
- 栈槽地址不会逃逸；
- 所有载入路径都已写入。

活跃值来自不同的写入位置时，以块参数合流，并在分支边上补充实参。循环不变的单一写入直接复用其值。

遇到以下情况时保留栈槽：易失访问、部分读写、类型混用、可能读取未初始化的值，或块参数和 SSA 定义达到容量限制。现有后端仍按其栈槽和临时位置规则分配 SSA 值。

用例见 [`tests/ir/promote.ir`](https://github.com/ccx-lang/ccx/blob/main/tests/ir/promote.ir) 和循环执行用例 [`tests/language/promote.ccx`](https://github.com/ccx-lang/ccx/blob/main/tests/language/promote.ccx)。

### 死代码清理的复制方式

死代码清理用独立数组重建保留的 IR 指令。在 macOS 上运行的 CCX 用 libSystem 的 `memcpy` 批量复制指令，静态 Linux 上运行的 CCX 保留内联结构体复制。在 AArch64 Linux 自举的对照中，调用当前逐字节实现的运行时 `memcpy` 会增加编译耗时。

## 自举性能基准

[`tools/benchmark_bootstrap.py`](https://github.com/ccx-lang/ccx/blob/main/tools/benchmark_bootstrap.py) 用同一个编译器和固定源码对比 `-O0` 与 `-O1`。每档预热一次，随后交替构建，关闭模块缓存，并校验同档产物的 SHA-256 一致。报告包含墙钟时间、构建分阶段耗时、机器码节大小和产物摘要。

```sh
python3 tools/benchmark_bootstrap.py ./ccx build/benchmark --target aarch64-macos-lp64
```

RV64 等跨架构环境可用 `--runner=qemu-riscv64` 启动对应的静态编译器。比较不同编译器时，可针对同一个 `--source-root` 分别运行基准。记录性能趋势时使用相同的目标、运行环境和源码快照。

## 后续工作

块参数常量传播、窄标量提升、函数内联，以及后端的活跃区间分析、寄存器分配和栈槽复用都还在计划中，状态见[路线图](/project/roadmap/)。
