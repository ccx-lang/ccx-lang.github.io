---
title: ccx test 与覆盖率
description: 用 ccx test 运行原生单元测试和 IR 变异测试，用 --coverage-map 生成覆盖率插桩程序和报告。
sources:
  - src/cli.ccx
  - src/main.ccx
  - src/build.ccx
  - src/mutate.ccx
  - tools/coverage.py
  - LANGUAGE.md#原生单元测试
  - LANGUAGE.md#ir-变异测试
  - DESIGN.md#ccx-原生覆盖率
  - RELEASE.md#发布包
sourceCommit: befacc2
---

`ccx test 清单` 编译清单中的测试，在独立的进程中逐个运行，并报告结果。加上 `--mutate` 时，它在 IR 上生成变异体，检验测试能否发现这些改动。`--coverage-map` 为测试、单个模块文件或清单构建生成覆盖率插桩。

`#test`、`#test[exit=..., stderr=...]`、`assert` 和 `#mutate[...]` 的写法与算子组见[测试声明](/reference/tests/)。本页只讲命令和输出。

## 示例

```ccx title="limit.ccx"
module app.limit;

export int at_least(int value, int limit) {
    return value >= limit;
}

export int twice(int value) {
    return value * 2;
}
```

```ccx title="limit_test.ccx"
module tests.limit;

import app.limit as limit;

extern "C" long write(int fd, const void *data, unsigned long size);
extern "C" void exit(int status);

#test
#mutate[limit::at_least, comparison]
void checks_boundary(void) {
    assert(limit::at_least(18, 18));
    assert(!limit::at_least(17, 18));
}

#test
#mutate[module limit]
void doubles(void) {
    assert(limit::twice(3) == 6);
}

#test[exit=2, stderr="bad input"]
void reports_bad_input(void) {
    write(2, "bad input\n", 10);
    exit(2);
}
```

```text title="limit.build"
module app.limit limit.ccx
module tests.limit limit_test.ccx
test tests.limit
```

清单用 `test` 登记独立测试模块，也可以用 `test-source` 为模块登记私有实现测试文件，见[构建清单](/tools/build-manifest/)。清单没有写 `target`，目标描述用 `--target-file` 给出，`CCX_TARGETS` 的求法见 [ccx 命令行](/tools/cli/)。

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
```

```text
Tests: build/test/run-WrInoi
PASS tests.limit::checks_boundary
PASS tests.limit::doubles
PASS tests.limit::reports_bad_input
Result: 3 passed, 0 failed, 0 errors
```

测试程序在本机执行，因此目标须能在当前机器运行，或者用 `--runner` 指定运行器。测试只支持 Linux 和 macOS 目标。平台为 `none` 的目标报告 `native test execution requires a hosted target`，Windows 目标报告 `Windows native test runtime is unavailable`，两者都可以使用 `--list`。

## 选项

| 选项 | 取值 | 含义 | 默认 |
| --- | --- | --- | --- |
| `--list` | | 编译并列出测试全名，不运行 | |
| `--filter=PATTERN` | 通配模式 | 按 `模块名::测试名` 选择测试。`*` 匹配任意长度，`?` 匹配一个字符，不含通配符时须完全相同 | 全部测试 |
| `--target-file=FILE` | 目标描述路径 | 覆盖清单的 `target` | 清单的 `target` |
| `--runner=PROGRAM` | 程序名或路径 | 通过该程序启动测试程序，用于交叉执行 | 直接执行 |
| `--timeout-ms=N` | 1 到 3600000 | 单个测试的运行时限，从测试程序写下启动记录时算起 | 10000 |
| `--start-timeout-ms=N` | 1 到 3600000 | 从创建进程到写下启动记录的时限 | 10000 |
| `--jobs=N` | 1 到 64 | 同时运行的测试进程数 | 可用处理器数，至多 64 |
| `-O0`、`-O1` | | 测试构建的 IR 优化级别，与 `ccx build -O1` 相同 | `-O0` |
| `--coverage-map=FILE` | 路径 | 生成带覆盖率插桩的测试程序 | |
| `--mutate` | | 运行 IR 变异测试 | |
| `--min-mutation-score=PERCENT` | 0 到 100 | 检出率门槛 | 0 |
| `--mutation-batch-size=N` | 1 到 4096 | 每个测试程序包含的变异体数上限 | 自动拆批 |
| `--timeout-multiplier=K` | 0 到 1000 | 变异运行的时限为原逻辑耗时的 K 倍，0 表示使用 `--timeout-ms` | 10 |

清单路径必须紧跟在 `test` 之后。每个选项至多出现一次，值不能为空。`ccx test` 不接受 `--target=ID`。

| 组合限制 | 诊断 |
| --- | --- |
| `-O1` 不能与 `--list`、`--mutate` 或 `--coverage-map` 同用 | `-O1 requires ordinary test execution` |
| `--coverage-map` 不能与 `--list` 或 `--mutate` 同用 | `coverage requires unmodified test execution` |
| `--min-mutation-score`、`--mutation-batch-size` 和 `--timeout-multiplier` 要求 `--mutate`，且不能与 `--list` 同用 | `mutation controls require --mutate execution` |
| 未知、重复或空值的选项，以及多余的位置参数 | `unsupported or duplicate test option` |
| 没有测试匹配 `--filter` | `no tests match the filter` |

## 输出与结果

普通运行先打印本次的结果目录，再按测试在清单中的顺序输出结果行，最后一行汇总。输出顺序与 `--jobs` 无关。

| 结果 | 含义 |
| --- | --- |
| `PASS` | 测试函数正常返回且进程以 0 退出，或者满足 `#test[exit=N]` 和 `stderr` 条件 |
| `FAIL` | 断言失败、超时、收到信号、以不符的状态退出、在测试函数返回前退出，或者 `exit=` 测试正常返回。括号内给出原因 |
| `ERROR` | 测试框架故障：进程无法创建，运行器或测试程序没有在启动时限内启动，或者结果记录缺失、损坏 |

失败行下方列出该测试的输出文件。断言失败时另起一行给出断言的位置和表达式。下面的输出来自两个失败的测试：第一个先向标准输出写了一行，再断言失败，第二个声明 `#test[exit=1]` 却正常返回。

```text
Tests: build/test/run-jlpAbO
FAIL tests.fail::wrong_expectation
fail_test.ccx:10:5: assertion failed: limit::twice(2) == 5
  output: build/test/run-jlpAbO/result-1-0.stdout
FAIL tests.fail::returns_normally (returned instead of exiting with status 1)
Result: 0 passed, 2 failed, 0 errors
```

`#test[exit=N, stderr="片段"]` 在命令侧的判定如下：

| 测试行为 | 结果行 |
| --- | --- |
| 以状态 `N` 退出，标准错误包含片段 | `PASS` |
| 以其他状态退出 | `FAIL 名称 (exit 3, expected 2)` |
| 标准错误不含片段 | `FAIL 名称 (stderr did not contain bad input)` |
| 测试函数正常返回 | `FAIL 名称 (returned instead of exiting with status 1)` |
| 普通 `#test` 在函数返回前调用 `exit` | `FAIL 名称 (exited before the test returned)` |
| 收到信号 | `FAIL 名称 (signal 11)` |
| 超过 `--timeout-ms` | `FAIL 名称 (timeout)` |

`--list` 每行输出一个测试全名，不创建结果目录：

```text
tests.limit::checks_boundary
tests.limit::doubles
tests.limit::reports_bad_input
```

## 退出状态

| 状态 | 含义 |
| --- | --- |
| 0 | 所选测试全部通过。使用 `--mutate` 时还要求没有 `ERROR` 变异体，且检出率不低于门槛 |
| 1 | 有测试失败，或者检出率低于 `--min-mutation-score` |
| 2 | 用法、清单、编译或链接错误，或者测试框架故障 |

`ccx test` 的所有诊断都以状态 2 结束，例如找不到清单或选项取值超出范围。

## 结果目录

每次运行在当前目录的 `build/test/` 下新建 `run-XXXXXX` 目录，缺少的 `build/` 和 `build/test/` 会自动创建。

| 文件 | 内容 |
| --- | --- |
| `suite` | 测试程序 |
| `result-测试编号-变异编号` | 结果记录。变异编号 0 表示原逻辑 |
| `result-测试编号-变异编号.stdout`、`.stderr` | 测试写到标准输出和标准错误的内容，未写内容的文件会删除 |
| `result-测试编号-变异编号.retry` 及其 `.stdout`、`.stderr` | 变异运行超时后复核的记录和输出 |
| `result-测试编号-0.PID.profile` | `--coverage-map` 运行的计数文件 |
| `mutation.log` | 变异测试的报告 |
| `batch-N/suite` | 变异测试拆批时各批次的测试程序 |

在同一目录并行运行多个 `ccx test` 时，每次运行各有自己的 `run-*` 目录。

## 进程与时限

- 每个测试在独立的进程和进程组中运行，从自己的全局状态开始。
- `--start-timeout-ms` 限制进程创建、装载、运行器启动以及 macOS 首次运行新程序时的签名检查。超出时报告 `ERROR (the test program did not start: timeout)`。
- `--timeout-ms` 从测试程序写下启动记录、开始执行测试函数时算起。超时后，`ccx test` 向测试的进程组发送 `SIGTERM`，0.5 秒后发送 `SIGKILL`，运行器派生的进程一并结束，其他测试照常运行。
- `ccx test` 收到 `SIGINT`、`SIGTERM` 或 `SIGHUP` 时，先结束所有正在运行的测试进程组。
- `--jobs` 默认取可用处理器数：macOS 读取 `hw.activecpu`，Linux 统计 `sched_getaffinity` 返回的处理器集合。并行运行的测试应避免写入同一文件。

```sh
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --jobs=1 --timeout-ms=5000
```

## 运行器

`--runner=PROGRAM` 让每个测试经运行器启动，常用于在 QEMU 用户态中运行其他架构的测试。运行器按 `PATH` 查找，收到的参数依次为测试程序、测试编号、变异测试时的变异编号和结果记录路径。

```text
PROGRAM build/test/run-XXXXXX/suite 测试编号 [变异编号] 结果记录路径
```

`--runner` 的值是单个程序名，不按空格拆分参数。需要额外参数时，写一个转发全部参数的包装脚本。运行器无法启动时，结果为 `ERROR (the test program did not start: exit 127)`。

经 `docker run` 等客户端在其他进程空间运行测试时，客户端须把信号转发给测试程序，并避免测试程序成为容器中的 1 号进程，例如使用 `docker run --init`。

## IR 变异测试

`--mutate` 先按全部 `#mutate` 标记枚举变异点，把变异开关编入测试程序，运行原逻辑，再以独立进程运行各变异体。

```sh
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --mutate --min-mutation-score=80
```

```text
Tests: build/test/run-Xu75XC
Mutation binaries: 1
Mutation batch 1: IDs 1-2 (suite)
PASS tests.limit::checks_boundary
PASS tests.limit::doubles
PASS tests.limit::reports_bad_input
Baseline: 3 passed, 0 failed, 0 errors
KILLED 1 limit.ccx:4:18 app.limit::at_least lt.s -> lt-or-equal by tests.limit::checks_boundary (assertion at limit_test.ccx:11:5)
KILLED 2 limit.ccx:8:18 app.limit::twice mul.wrap.i32 -> add.wrap.i32 by tests.limit::doubles (assertion at limit_test.ccx:18:5)
Mutation score: 100% (2 killed, 0 survived, 0 uncovered, 0 errors)
Mutation sites reached: 2/2
```

结果行依次给出判定、变异编号、源码位置、所在函数和变异内容。

| 判定 | 含义 |
| --- | --- |
| `KILLED` | 某个到达该位置的测试失败。`by` 之后是首个检出测试及原因 |
| `SURVIVED` | 至少一个测试执行了该变异，所有参与判定的测试都通过 |
| `UNCOVERED` | 所选测试在原逻辑中都没有到达该位置 |
| `ERROR` | 测试框架故障，例如测试没有启动、结果记录损坏，或者变异运行没有到达原逻辑已到达的位置 |

检出率为 `KILLED ÷ (KILLED + SURVIVED + UNCOVERED)`。`ERROR` 不计入检出率，出现时命令以状态 2 结束。原逻辑运行失败时停止变异判定。检出率低于 `--min-mutation-score` 时以状态 1 结束。

- **编号**：变异编号按清单中全部 `#mutate` 范围统一枚举，与 `--filter` 和批次大小无关。编译器、源码和目标相同时，同一编号总是指向同一处变异。
- **拆批**：IR 达到容量上限前自动拆成多个测试程序。`--mutation-batch-size=N` 限制每批的变异体数。每个批次在输出中记录编号区间和测试程序，例如 `Mutation batch 2: IDs 2-2 (batch-2/suite)`。`--filter` 选出的测试用不到的批次不编译。测试程序拒绝不属于本批次的编号，以退出状态 125 报告启动错误。
- **时限**：每个测试在变异运行中的时限为原逻辑耗时的 K 倍，至少 200 毫秒，至多 `--timeout-ms`。K 由 `--timeout-multiplier` 指定。超过该时限的运行以四倍时限复核一次，仍不超过 `--timeout-ms`，复核也超时才记为 `timeout` 检出。
- **并行**：原逻辑和变异体都以 `--jobs` 为进程数上限。同一 IR 函数的变异体按编号依次判定，不同函数的变异体同时运行。各测试结果一致时，判定、检出测试和输出顺序与 `--jobs` 无关。

结果行同时写入结果目录的 `mutation.log`。日志开头记录清单、目标、运行器、筛选模式、时限、批次大小、门槛、所选测试及其 `#mutate` 范围，每个结果行附带耗时，最后的 `Time:` 行记录原逻辑和变异体的总耗时、进程数和复核次数。

```text
CCX mutation report
Manifest: limit.build
Target: aarch64-macos-lp64 (.../lib/ccx/targets/aarch64-macos-lp64.target)
Runner: none
Filter: none
Timeout: 10000 ms per test
Mutant timeout: 10 times the baseline run, at least 200 ms, retried with 4 times that
Batch size: automatic
Minimum score: 80%
Selected tests: 3 of 3
  tests.limit::checks_boundary
    #mutate[app.limit::at_least, comparison] at limit_test.ccx:9:1
  tests.limit::doubles
    #mutate[module app.limit, arithmetic, comparison, bitwise] at limit_test.ccx:16:1
  tests.limit::reports_bad_input [exit=2]
Mutants: 2 at 2 sites
```

日志中的 `#mutate` 范围写成全名，并列出实际启用的算子组。

不带 `--mutate` 的 `ccx test` 同样检查 `#mutate` 的范围，未知函数等错误在两种模式下给出相同诊断。

## 覆盖率

`--coverage-map=FILE` 生成带计数插桩的可执行文件，并把源码位置映射写到 `FILE`。程序运行时把计数写到 `CCX_PROFILE_FILE` 指定的文件，再用报告工具合并映射和计数。

| 入口 | 命令 |
| --- | --- |
| 单个模块文件 | `ccx --target=ID --emit=exe --coverage-map=MAP 源码.ccx -o 程序` |
| 构建清单 | `ccx build 清单 --coverage-map=MAP` |
| 原生测试 | `ccx test 清单 --coverage-map=MAP` |

覆盖率只用于 Linux ELF 和 macOS Mach-O 可执行文件，只记录模块代码。直接编译时要求模块输入和 `--emit=exe`。清单构建时不能与 `--cache-dir` 或 `--emit` 同用。测试时不能与 `--list`、`--mutate` 或 `-O1` 同用。映射路径不能与产物、`--stats` 文件或任何输入相同。

### 单个模块文件

```ccx title="example.ccx"
module example.coverage;

static int step(int enabled)
{
    if (enabled)
        return 3;
    return 1;
}

int main(void)
{
    return step(1) + step(0) != 4;
}
```

```sh
mkdir -p build/profiles
ccx --target=aarch64-macos-lp64 --emit=exe --coverage-map=build/example.map example.ccx -o build/example
CCX_PROFILE_FILE='build/profiles/example-%p.profile' ./build/example
ls build/profiles
```

### 计数文件

| 环境变量 | 作用 |
| --- | --- |
| `CCX_PROFILE_FILE` | 计数文件路径模板。`%p` 展开为写出计数的进程 PID。未设置、为空或文件无法创建时不写计数 |
| `CCX_PROFILE_MODE=mmap` | 启动时创建共享映射文件，执行中直接更新计数。进程被信号终止后仍可读取已更新的计数 |

- 默认模式在 `main` 返回时写出计数。Linux 也在通过 CCX 系统调用入口退出前写出，macOS 通过 `atexit` 在调用 `exit` 时写出，因此以诊断结束的路径也有计数。
- 文件以独占方式创建，权限为 0600。同名文件已存在时保留原文件，本次运行不写计数。程序的退出状态不受影响。
- 输出目录须事先创建。相对路径在默认模式下按写出时的工作目录解释，在映射模式下按启动时的工作目录解释。模板和展开后的路径至多 4095 字节。
- 映射模式适用于单线程程序。`fork` 后父子进程共用同一个映射文件，并发递增可能少计。
- `ccx test --coverage-map` 自动为每个测试进程生成计数文件，写在结果目录的 `result-测试编号-0.PID.profile`，不需要设置 `CCX_PROFILE_FILE`。

### 报告

报告工具是 ccx 仓库中的 [`tools/coverage.py`](https://github.com/ccx-lang/ccx/blob/main/tools/coverage.py)，需要 Python 3。发布包不包含这个工具，使用时从仓库取得与编译器同版本的文件。

```sh
python3 coverage.py build/example.map build/profiles/example-*.profile --format text
```

```text
File  lines  branches  functions  regions
example.ccx  6/6 (100.00%)  2/2 (100.00%)  2/2 (100.00%)  4/4 (100.00%)
Total  6/6 (100.00%)  2/2 (100.00%)  2/2 (100.00%)  4/4 (100.00%)
```

```text
python3 coverage.py MAP PROFILE... [--format json|text|annotated|lcov]
    [--min-lines=PERCENT] [--min-branches=PERCENT] [--baseline-target=ID]
```

| 参数 | 含义 | 默认 |
| --- | --- | --- |
| `MAP` | `--coverage-map` 写出的映射 | |
| `PROFILE...` | 一个或多个计数文件，按计数器累加 | |
| `--format` | `json` 输出完整数据，`text` 输出按文件汇总，`annotated` 输出带计数的源码，`lcov` 输出 LCOV tracefile | `json` |
| `--min-lines`、`--min-branches` | 行和分支覆盖率门槛，0 到 100 的百分数，可带小数 | 0 |
| `--baseline-target=ID` | 使用仓库为该编译器目标记录的门槛，读取与工具同目录的 `coverage_baselines.json`，供 ccx 开发门禁使用 | |

报告按文件给出行、分支、函数和区间四项覆盖率。低于门槛时，报告照常输出，标准错误给出不达标的指标，工具以状态 1 退出。计数文件来自其他映射或数据损坏时，工具以状态 2 退出。

```text
native coverage lines 83.33% below 90.00%
native coverage branches 50.00% below 60.00%
```

`annotated` 从当前目录解析相对源码路径。`lcov` 输出可交给 LCOV 的 `genhtml` 生成 HTML，同一行既有已执行语句又有未求值条件时，可用 `genhtml --rc check_data_consistency=0` 跳过一致性检查。

```sh
python3 coverage.py build/example.map build/profiles/example-*.profile --format annotated
python3 coverage.py build/example.map build/profiles/example-*.profile --format lcov > build/example.info
```

### 测试覆盖率

```sh
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --coverage-map=build/limit.map
python3 coverage.py build/limit.map build/test/run-XXXXXX/result-*.profile --format text
```

把 `run-XXXXXX` 换成 `Tests:` 行打印的目录。在容器中运行时，用运行测试进程的 UID 读取计数文件。

计数规则，例如短路运算、`switch` 标签和常量条件如何计数，以及与 LLVM 覆盖率的差异，见 ccx 仓库的[原生覆盖率设计](https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#ccx-原生覆盖率)。
