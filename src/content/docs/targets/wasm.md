---
title: WebAssembly
description: 用 wasm32-none 生成 WebAssembly Core 1.0 模块，导出函数和线性内存，链接 CCX Wasm 对象，以及当前的支持范围。
sources:
  - README.md#webassembly
  - LANGUAGE.md#webassembly
  - LANGUAGE.md#单个模块文件
  - DESIGN.md#webassembly
  - targets/wasm32-none.target
  - tests/wasm/
  - tests/wasm.sh
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md
sourceCommit: befacc2
---

`wasm32-none` 目标生成 WebAssembly Core 1.0 模块。模块没有程序入口，也不导入任何宿主函数。宿主实例化模块后，调用显式导出的函数。

| 项目 | 值 |
| --- | --- |
| 目标 ID | `wasm32-none` |
| `target.os`、`target.arch`、`target.abi` | `none`、`wasm32`、`ilp32` |
| 数据模型 | ILP32：指针、`int` 和 `long` 占 4 字节，`long long` 占 8 字节 |
| 输出 | Core 1.0 模块（`--emit=exe`）、CCX Wasm 对象（`--emit=obj`）、文本 IR（`--emit=ir`） |

CI 用 `wasm-tools` 或 `wasm-validate` 验证生成的模块，再用 Node.js 实例化并调用导出函数。

## 导出函数

```ccx title="sum.ccx"
module example.sum;

static long step(long total, long value)
{
    return total + value;
}

extern "C" long sum(long count)
{
    long total = 0;
    while (count > 0) {
        total = step(total, count);
        --count;
    }
    return total;
}
```

```sh
ccx --target=wasm32-none --emit=exe --wasm-export=sum=sum sum.ccx -o sum.wasm
node -e 'WebAssembly.instantiate(require("node:fs").readFileSync("sum.wasm")).then(({instance}) => console.log(instance.exports.sum(6)))'
```

Node.js 输出 `21`。

`--wasm-export=NAME=SYMBOL` 把 `SYMBOL` 以名称 `NAME` 导出给宿主，选项可以重复。可执行模块至少要有一个导出，否则报 `WebAssembly requires at least one explicit export`。

`SYMBOL` 的写法：

| 写法 | 含义 |
| --- | --- |
| `sum` | C 链接名称，例如 `extern "C"` 定义的函数。 |
| `example.sum::step` | 模块中的函数，写模块名和函数名。私有函数也可以导出。 |
| `@memory` | 线性内存。 |

源码中的 `export` 只控制 CCX 模块之间的可见性，宿主能看到哪些函数由导出项决定。链接多个对象时，导出项优先选同名的公开定义，其次选唯一的同名私有定义。

Wasm 模块没有程序入口，`main` 是带模块限定名的普通私有函数。和其他私有函数一样，它要被其他定义引用或被导出，例如 `--wasm-export=run=example.hello::main`。

## 导出线性内存

宿主要读写模块的数据时，用 `@memory` 导出线性内存：

```ccx title="counter.ccx"
module example.counter;

static int counts[4];

extern "C" int bump(int slot)
{
    counts[slot & 3] += 1;
    return counts[slot & 3];
}

extern "C" int *counts_address(void)
{
    return counts;
}
```

```sh
ccx --target=wasm32-none --emit=exe --wasm-export=bump=bump \
    --wasm-export=counts=counts_address --wasm-export=memory=@memory counter.ccx -o counter.wasm
```

```js title="run.mjs"
import { readFileSync } from "node:fs";
const { instance } = await WebAssembly.instantiate(readFileSync("counter.wasm"));
const { bump, counts, memory } = instance.exports;
bump(1); bump(1); bump(2);
const view = new Int32Array(memory.buffer, counts(), 4);
console.log(Array.from(view));
```

`node run.mjs` 输出 `[ 0, 2, 1, 0 ]`。指针在 Wasm 中是 32 位整数，即线性内存中的字节偏移。

## 多个模块

用构建清单描述多个模块，用 `wasm-export` 指令导出函数。`target` 是目标描述的路径，取得方法见[安装](/start/install/)。

```ccx title="math.ccx"
module app.math;

export int square(int value)
{
    return value * value;
}
```

```ccx title="main.ccx"
module app.main;

import app.math as math;

export int area(int width)
{
    return math::square(width);
}
```

```text title="app.build"
target targets/wasm32-none.target
module app.math math.ccx
module app.main main.ccx
wasm-export area app.main::area
output app.wasm
```

```sh
ccx build app.build
```

`instance.exports.area(7)` 返回 49。可执行构建可以加 `--cache-dir=DIR`，按模块缓存对象和接口。清单的其他指令见[构建清单](/tools/build-manifest/)。

## 对象与链接

`--emit=obj` 从单文件模块、文本 IR 或构建清单生成 CCX Wasm 对象，再用 `--emit=exe` 链接并指定导出项：

```ccx title="provider.ccx"
module example.provider;

extern "C" int twice_c(int value)
{
    return value * 2;
}
```

```ccx title="consumer.ccx"
module example.consumer;

extern "C" int twice_c(int value);

extern "C" int run(int value)
{
    return twice_c(value) + 1;
}
```

```sh
ccx --target=wasm32-none --emit=obj provider.ccx -o provider.o
ccx --target=wasm32-none --emit=obj consumer.ccx -o consumer.o
ccx --target=wasm32-none --emit=exe --wasm-export=run=run consumer.o provider.o -o linked.wasm
```

`instance.exports.run(20)` 返回 41。

CCX Wasm 对象以文本 IR 保存，带有目标和布局标识，只能与采用同一布局的 CCX Wasm 对象链接，不是标准的 Wasm 可重定位对象。链接时检查重复定义、缺失的符号和函数签名。生成对象或 IR 时也可以给出 `--wasm-export`，它只把点名的私有函数标记为已引用，链接时仍要指定导出项。

## 内存与运行时行为

- 模块按需要生成固定页数的线性内存，宿主调用 `memory.grow` 会失败。静态数据从地址 16 开始，最多使用前 32 MiB。
- 需要栈帧时，在静态数据上方保留 1 MiB 栈。栈用尽时触发 trap，之后应重新实例化模块再调用。
- 访问超出线性内存边界时，由引擎触发 trap。`unreachable()` 也触发 trap。
- 模块不导入任何函数。引用未定义的外部函数时链接报错，例如 `undefined WebAssembly function: host_log`。
- 模块文件最大 4 MiB，包括代码、初始化数据和各节的开销。

## span 与受管堆

函数内可以用 `span` 借用普通数组，下标和 `span_sub` 照常检查范围，`foreach` 也可以遍历这样的视图。越界访问触发 trap。

```ccx title="span_wasm.ccx"
module example.span_wasm;

static int samples[4] = {10, 11, 12, 9};

extern "C" int total(void)
{
    span const int view = samples;
    int sum = 0;
    foreach (value in view)
        sum += value;
    return sum;
}

extern "C" int middle(int index)
{
    span const int view = span_sub(samples, 1, 2);
    return view[index];
}
```

```sh
ccx --target=wasm32-none --emit=exe --wasm-export=total=total \
    --wasm-export=middle=middle span_wasm.ccx -o span.wasm
node -e 'WebAssembly.instantiate(require("node:fs").readFileSync("span.wasm")).then(({instance}) => { const e = instance.exports; console.log(e.total(), e.middle(0), e.middle(1)); try { e.middle(2); } catch (err) { console.log(String(err)); } })'
```

```text
42 11 12
RuntimeError: unreachable
```

`middle(2)` 超出两个元素的子视图，引擎报告 trap。视图在 `wasm32-none` 上占 16 字节，由 32 位元素地址和 64 位元素个数组成。

当前后端的两项限制影响其余用法：

- `span` 形参按聚合值传递，后端还不支持聚合参数。程序含有带 `span` 形参的函数时，生成模块时报 `unsupported WebAssembly lowering: ...: aggregate parameter`。只生成对象或 IR 时不报错。
- 受管堆运行时通过函数指针调用分配器和元素清理函数，后端还不支持间接调用。使用 `heap` 的程序在清单中加入运行时后，链接时报 `indirect calls require a WebAssembly table`。只编译使用 `heap` 的单个模块文件时，链接报 `undefined WebAssembly function: __ccx_heap_allocate` 等。

语言规则见[受管堆与借用](/reference/heap/)。CI 生成并验证一个用 `span_sub` 借用数组的模块，检查视图的 32 位布局和越界陷入。

## 支持范围与后续计划

当前支持整数运算、指针访问、静态数据、BSS、栈对象、直接调用、分支和循环，以及 CCX 模块之间的链接。

以下能力留待后续阶段：

- 间接调用和函数指针。受管堆运行时依赖这项能力。
- 聚合按值传递的调用 ABI。`span` 形参依赖这项能力。
- 与标准 Wasm 可重定位对象互操作。
- WASI。

`--emit=bin` 不适用于本目标。后端的实现方式见[对象与链接](/internals/linking/)，后续安排见[路线图](/project/roadmap/)。
