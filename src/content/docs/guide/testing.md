---
title: 测试
description: 用 `#test` 编写原生单元测试，用 `ccx test` 运行，并查看覆盖率。
sidebar:
  label: 9. 测试
sources:
  - LANGUAGE.md#原生单元测试
  - LANGUAGE.md#ir-变异测试
  - tools/coverage.py
sourceCommit: befacc2
---

测试是语言的一部分，不用外部框架。`#test` 标记测试函数，`assert` 写断言，`ccx test` 编译并在独立进程里逐个运行。它还能做变异测试——检验测试本身是否足够严格。

## 第一个测试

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

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
```

```text
Tests: build/test/run-zkVxpO
PASS tests.limit::checks_boundary
PASS tests.limit::doubles
PASS tests.limit::reports_bad_input
Result: 3 passed, 0 failed, 0 errors
```

写法要点：

- `#test` 从行首开始、独占一行，标记紧随其后的函数。函数须写成 `void 名称(void)`，参数列表不能写 `()`。
- 测试全名是 `模块名::测试名`。每个测试在**独立进程**中运行，从自己的全局状态开始。
- 正常返回且进程以状态 0 结束时通过。
- `assert(表达式);` 可以写在测试根的任意函数里，包括辅助函数。条件只求值一次；为假时报告源码位置和表达式，并立即结束该测试进程。
- 测试根里 `assert` 是保留名，不能声明同名定义。生产模块里的 `assert` 仍是普通标识符。

## 两种测试根

测试声明只能出现在测试根中，清单用两种方式登记：

| 指令 | 用途 | 能访问什么 |
| --- | --- | --- |
| `test 模块名` | 独立测试模块 | 只能通过别名用其他模块的**公开**接口 |
| `test-source 模块名 路径` | 为已登记模块指定测试文件 | 该模块的**私有**实现 |

上例用的是 `test`。要测私有函数就用 `test-source`：

```ccx title="bytes.ccx"
module example.bytes;

static int clamp(int value, int limit) {
    return value > limit ? limit : value;
}

export int bounded(int value) {
    return clamp(value, 4);
}
```

```ccx title="bytes_test.ccx"
module example.bytes;

#test
void clamp_keeps_small_values(void) {
    assert(clamp(3, 4) == 3);
    assert(clamp(9, 4) == 4);
}
```

```text title="bytes.build"
module example.bytes bytes.ccx
test-source example.bytes bytes_test.ccx
```

```sh
ccx test bytes.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
```

```text
Tests: build/test/run-sUa6eW
PASS example.bytes::clamp_keeps_small_values
Result: 1 passed, 0 failed, 0 errors
```

`clamp` 是私有的，测试文件直接调用了它。注意：

- 测试文件的 `module` 声明须与被测模块**同名**，每个模块至多一个测试文件。
- 测试文件不能写 `export` 和 `extern "C"`，不能给被测模块的结构体加方法，名字也不能覆盖被测模块的名字。
- **生产源码看不到测试文件**。普通 `ccx build` 跳过测试文件及其导入。
- 在普通模块里写 `#test` 会报错 `test syntax requires a test root; use test-source or a separate test module`。

## 期望退出状态与标准错误

有些代码的行为就是「打印诊断然后退出」。这类路径用 `#test[exit=N]` 检验：

```ccx
#test[exit=2, stderr="bad input"]
void reports_bad_input(void) {
    write(2, "bad input\n", 10);
    exit(2);
}
```

- `exit=N` 要求进程在返回前以状态 `N` 结束，`N` 是 0 到 255 的整型常量表达式。
- 带 `exit=` 的测试，如果函数正常返回、以其他状态退出、收到信号、超时或断言失败，都判为失败。
- `stderr="片段"` 额外要求捕获的标准错误包含这段连续字节。片段非空，可以用转义表示换行。
- `exit` 必须写在前面，`stderr` 只能跟在它后面。

这也是为什么 CCX 程序在没有输出接口时仍然可测：退出状态和标准错误都是可断言的行为。

## 变异测试：检验测试够不够严格

`--mutate` 在 IR 上生成变异体（改一个运算符、翻一个条件），再跑测试看能不能发现。发现不了，说明测试有漏洞。

`#mutate[范围]` 写在 `#test` 和函数定义之间，指定要变异哪些代码：

- `limit::at_least` —— 以别名限定的导出函数。
- `module limit` —— 整个模块，包括私有辅助函数。
- 范围后可以逗号指定算子组，如 `comparison`。省略时默认启用 `arithmetic`、`comparison`、`bitwise`。

```sh
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --mutate
```

```text
Tests: build/test/run-mdSalf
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

每条 `KILLED` 都说明了：改了哪里、改成什么、被哪个测试的哪条断言抓住。这正是变异测试的价值——它把「测试覆盖到了」变成「测试真的能发现错误」。

`--min-mutation-score=80` 可以设检出率门槛，低于门槛时命令以非 0 状态结束，适合放进 CI。

**读报告时先剔除等价变异。**有些变异不改变语义（例如把 `max` 守卫的边界互换），任何测试都杀不掉它们，因此检出率有上限。`SURVIVED` 不一定是测试的错。

`#mutate` 是「测试 → 被测范围」的责任绑定：只有被标记且真正执行到的范围参与判定。算子组全表与判定规则见 [ccx test 与覆盖率](/tools/test-and-coverage/#ir-变异测试)。

## 覆盖率

`--coverage-map=FILE` 生成带计数插桩的测试程序，并把源码位置映射写到 `FILE`：

```sh
ccx test limit.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --coverage-map=build/limit.map
python3 coverage.py build/limit.map build/test/run-XXXXXX/result-*.profile --format text
```

把 `run-XXXXXX` 换成 `Tests:` 行打印的目录。`ccx test --coverage-map` 会自动为每个测试进程写出计数文件，不需要设置 `CCX_PROFILE_FILE`。

```text
File  lines  branches  functions  regions
limit.ccx  4/4 (100.00%)  0/0 (100.00%)  2/2 (100.00%)  2/2 (100.00%)
limit_test.ccx  8/8 (100.00%)  0/0 (100.00%)  3/3 (100.00%)  5/5 (100.00%)
Total  12/12 (100.00%)  0/0 (100.00%)  5/5 (100.00%)  7/7 (100.00%)
```

**报告工具 `coverage.py` 不在发布包里**，要从 ccx 仓库取与编译器同版本的 [`tools/coverage.py`](https://github.com/ccx-lang/ccx/blob/main/tools/coverage.py)，需要 Python 3。

- `--format` 可选 `text`（按文件汇总）、`annotated`（带计数的源码）、`lcov`（交给 `genhtml` 生成 HTML）、`json`（默认，完整数据）。
- `--min-lines`、`--min-branches` 设门槛，不达标时报告照常输出但工具以状态 1 退出。
- 覆盖率只支持 Linux ELF 和 macOS Mach-O 可执行文件，只记录模块代码。
- 也可以对单个模块文件（`ccx --emit=exe --coverage-map=MAP`）或清单构建（`ccx build --coverage-map=MAP`）插桩。

## 运行限制

测试程序在**本机执行**，所以目标须能在当前机器运行，或用 `--runner` 指定运行器（例如 QEMU 用户态）。

- 只支持 Linux 和 macOS 目标。平台为 `none` 的目标报 `native test execution requires a hosted target`，Windows 目标报 `Windows native test runtime is unavailable`；两者都可以用 `--list` 列出测试。
- `--mutate` 不能与 `--coverage-map`、`--list` 或 `-O1` 同用。
- 退出状态：0 表示全部通过（带 `--mutate` 时还要求没有 `ERROR` 变异体且检出率达到门槛）。

## 指南读完了

九章走完，你已经能写模块、用类型和方法、管理堆内存、组织多模块项目、对接 C、面向多个目标生成产物，并为这些代码写测试。

接下来按需查：

- [语言参考](/reference/notation/)：每条规则的完整定义。
- [工具](/tools/cli/)：命令行、构建清单、测试与文本 IR。
- [支持的目标](/targets/support/)：各平台的验证方式与限制。
- [不兼容变更与迁移](/project/breaking-changes/)：升级时要注意什么。
