---
title: 受管堆运行时
description: 受管堆的组成、句柄格式、槽表与空闲位图、缩容、引用计数、清理顺序、分配器接口、foreach 的降低、宿主 C 投影和性能基准。
sources:
  - DESIGN.md#受管堆运行时
  - DESIGN.md#开发门禁
  - README.md#受管堆示例
  - MEMORY_PRIMITIVES_DESIGN.md
  - LANGUAGE.md#受管堆与借用
  - AGENTS.md#契约与回归防护
  - runtime/managed_heap.ccx
  - runtime/heap_abi.ccx
  - runtime/heap_hosted.ccx
  - runtime/heap_clear.ccx
  - runtime/heap_clear_darwin.ccx
  - benchmarks/
  - tests/CI.md#检查分类与放置
sourceCommit: befacc2
---

受管堆由前端的降低和几个 CCX 运行时模块组成。前端把 `heap` 声明、下标、引用复制、弱引用提升和作用域清理降低为对 `__ccx_heap_` 前缀函数的普通调用。这些函数由 `runtime.heap_abi` 实现，它持有程序唯一的句柄表，句柄表本身由 `runtime.managed_heap` 实现。分配器和载荷清零由构建清单选择的模块提供。

本页面向编译器贡献者，命令在 ccx 仓库根目录运行，`./ccx` 是 `make` 构建的宿主版。语言规则见[受管堆与借用](/reference/heap/)，清单写法见[构建清单](/tools/build-manifest/)。

## 组成

| 层 | 位置 | 职责 |
| --- | --- | --- |
| 前端 | [`src/c.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/c.ccx) | 解析 `heap`、`weak heap`、`span` 和 `foreach`，生成运行时调用、清理边和元素清理函数 |
| 调用入口 | [`runtime/heap_abi.ccx`](https://github.com/ccx-lang/ccx/blob/main/runtime/heap_abi.ccx)，模块 `runtime.heap_abi` | 编译器调用的 C ABI 函数。持有静态句柄表，把不可恢复的失败转为陷入 |
| 句柄表 | [`runtime/managed_heap.ccx`](https://github.com/ccx-lang/ccx/blob/main/runtime/managed_heap.ccx)，模块 `runtime.managed_heap` | 槽、代次、空闲位图、强计数和缩容 |
| 清零 | `runtime/heap_clear.ccx` 或 `runtime/heap_clear_darwin.ccx`，模块 `runtime.heap_clear` | 将没有初值的载荷清零 |
| 分配器 | 清单选择。macOS 可用 `runtime/heap_hosted.ccx` | 实现 `__ccx_heap_resize` |

句柄表首版由同一线程访问，分配接口由调用方提供。编译器只在持有或借用拥有型引用期间解析对象地址。

## 句柄格式

`heap T` 和 `weak heap T` 都是 8 字节的句柄。低 32 位是从 1 开始的槽号，高 32 位是分配代次，零表示空句柄。

- 槽号直接索引槽表，代次区分先后占用同一槽的对象。
- 解析句柄时，槽号须在已用范围内，槽须存活，代次须与槽记录的相同，否则句柄失效。
- 槽每次被释放后代次加一，旧句柄因此不会匹配新对象。代次耗尽的槽释放后永久停用。

## 槽表与空闲位图

每个槽记录载荷地址、元素个数、元素大小、元素清理函数、代次、强计数和一个位图字。槽表通过分配器分配，初始容量为 8 个槽，此后每次扩容一倍。

分配优先复用槽号最小的空闲槽：

- 表单独缓存当前最小的空闲槽号。
- 其余空闲槽由分层位图索引，每层按 32 项分组。每个对齐的组把叶位图存在组内第一个槽的位图字中，上层摘要存在随后几个槽的位图字中。这些字与槽是否被占用无关，因此位图不需要另外分配内存。
- 取最小空闲槽时，从顶层摘要逐层找最低的置位，取出后逐层清除已经变空的摘要位。
- 没有空闲槽时使用下一个从未用过的槽，表满时扩容。

## 缩容

活动槽位都落在表的前四分之一时，运行时把空闲的表尾按半收缩，可以连续减半，最小容量为 8 个槽。

- 释放对象后，活对象数不超过容量的四分之一，并且释放的是最高的活动槽、活对象数恰好等于四分之一容量，或者被释放的对象带有元素清理函数时，运行时检查是否可以缩容。
- 被裁掉的槽如果已经用过，先把它们的下一代次保存在单独的历史数组中。表重新扩容后沿用这些代次，裁掉之前发出的句柄仍然无效。
- 收缩成功后，裁去范围外的空闲位，并重建保留范围的位图摘要。分配器缩小失败时，表保持原样。
- 析构回调返回后才尝试缩容，使仍在清理中的槽可以按原槽号重新定位。

## 强计数与弱引用

- 存活槽的强计数为零，表示分配时唯一的一份拥有型引用。首次复制或提升时把计数设为二，之后每次加一。
- 每释放一份拥有型引用，计数减一。最后一份引用释放时清理对象。
- 弱引用保存同一个句柄值，不改变计数。提升时检查句柄是否仍然存活且代次匹配，成功则计数加一，否则得到空句柄。任何仍存活的分配都可以被提升。
- 计数达到上限时，复制和提升报告计数耗尽，`runtime.heap_abi` 让程序陷入。
- 拥有型引用构成的环要由程序拆开，可以用弱引用表示回指。

运行时的引用提升区分对象不可用和计数耗尽，分配区分空结果、内存不足和尺寸溢出。

## 清理顺序

离开块时，局部对象按声明逆序清理。包含受管字段的结构体按字段声明逆序清理，堆中的受管元素按下标逆序清理，最后归还载荷。

最后一份拥有型引用释放时，运行时依次：

1. 清空槽的载荷地址，使句柄失效。
2. 调用元素清理函数。清理函数可以分配新对象或释放别的对象，表可能因此扩容并搬迁。
3. 通过分配器归还载荷。
4. 按槽号重新定位表项，代次加一，把槽登记为空闲。
5. 检查是否可以缩容。

元素类型含受管字段时，前端生成私有的元素清理函数，并在分配时交给运行时。清理函数从末尾元素向前遍历，按字段声明逆序释放每个元素持有的句柄。例如：

```ccx title="rec.ccx"
module example.rec;

struct Batch {
    heap int first;
    int tag;
    heap int second;
};

int main(void)
{
    heap struct Batch batches[2];
    return batches ? 0 : 1;
}
```

```sh
./ccx --target=aarch64-macos-lp64 --emit=ir rec.ccx -o build/rec.ir
```

`main` 用 `__ccx_heap_allocate_record` 分配，并传入下面的清理函数。它先释放偏移 16 处的 `second`，再释放偏移 0 处的 `first`：

```text
local func @ccx.heap.drop.1.0(%a0: ptr, %a1: i64) -> void abi 3185002991493662527 {
b0:
  br b1(%a1)
b1(%v2: i64):
  cbr i64 %v2, b2, b3
b2:
  %v3 = sub.wrap.i64 %v2, 1
  %v4 = mul.wrap.i64 %v3, 24
  %v5 = ptradd %a0, %v4
  %v6 = ptradd %v5, 16
  call void @__ccx_heap_release(%v6)
  call void @__ccx_heap_release(%v5)
  br b1(%v3)
b3:
  ret
}
```

## 调用入口

`runtime.heap_abi` 把一张零初始化的静态句柄表交给 `runtime.managed_heap`，并在每次分配时登记清单提供的 `__ccx_heap_resize`。前端生成的 IR 只调用下表中的入口。

| 入口 | 用途 | 失败时 |
| --- | --- | --- |
| `__ccx_heap_allocate(count, stride)` | 分配并清零元素 | 尺寸溢出时陷入。内存不足或长度为零时返回空句柄 |
| `__ccx_heap_allocate_record(count, stride, drop)` | 同上，元素带清理函数 | 同上 |
| `__ccx_heap_allocate_for_init(count, stride, drop)` | 花括号初始化使用，不清零载荷 | 同上 |
| `__ccx_heap_at(handle, index)` | 取元素地址 | 句柄失效或下标越界时陷入 |
| `__ccx_heap_data(handle)`、`__ccx_heap_length(handle)` | 取首元素地址和元素个数，用于建立 `span` | 空或失效的句柄得到空地址和零 |
| `__ccx_heap_retain(handle)` | 复制拥有型引用 | 非空句柄失效或计数耗尽时陷入 |
| `__ccx_heap_promote(handle)` | 弱引用提升 | 对象失效时返回空句柄，计数耗尽时陷入 |
| `__ccx_heap_alive(handle)` | 弱引用的布尔测试。拥有型句柄直接与零比较 | |
| `__ccx_heap_release(slot)` | 释放所有者变量中的引用，并把该变量清零 | 非空句柄失效时陷入 |

陷入通过 `unreachable()` 实现。`__ccx_heap_` 前缀的 C ABI 符号保留给 `runtime.heap_abi`，其他模块声明这类名称时报 `reserved heap runtime symbol`。分配器入口 `__ccx_heap_resize` 是唯一的例外。

## 分配器接口

构建清单另外选择分配器模块，实现公开的：

```ccx
extern "C" void *__ccx_heap_resize(void *memory, unsigned long long size);
```

- 空地址和正大小分配新块。
- 大小为零时释放原块。
- 扩容失败时保留原块并返回空地址。
- 正大小的结果满足目标支持的对象对齐。

载荷和槽表都通过这个接口分配，槽表扩容和缩容时传入原地址，因此调整大小时要保留原有内容。分配器不能回头调用句柄表。`runtime.heap_hosted` 在 macOS 上通过 `realloc` 和 `free` 实现这个接口，超出 `unsigned long` 的大小返回空地址。

## 清零与花括号初始化

没有初值的分配由 `runtime.heap_clear` 清零载荷。`runtime/heap_clear_darwin.ccx` 调用 libSystem 的 `memset`，`runtime/heap_clear.ccx` 按 8 字节的字写零，再逐字节处理剩余部分。两者都依赖分配器返回按对象对齐的内存。

带花括号初值的分配改用 `__ccx_heap_allocate_for_init`，运行时不清零。分配成功后，前端生成的代码逐项写入初值，并把省略的元素和字段置零。所有者在载荷写完之后才绑定，初值表达式因此无法经由正在声明的变量访问未初始化的元素。分配失败时句柄为空，初值表达式不求值。

## 访问与借用

- `data[i]` 每次调用 `__ccx_heap_at`，由运行时检查句柄和下标。前端在同一基本块内沿实际的写入和引用复制追溯已知的分配长度，常量下标越界时编译报错，例如 `heap subscript is out of bounds`。
- `span` 是由元素地址和 64 位元素个数组成的 16 字节聚合，在 `wasm32-none` 上同样占 16 字节。从堆所有者建立视图时调用一次 `__ccx_heap_data` 和 `__ccx_heap_length`。视图的下标和 `span_sub` 在生成的代码中直接与长度比较，越界时执行 `unreachable`。
- 借用期间不能替换或转交被借用的所有者。直接传给 `span` 形参的借用在调用返回时结束。

## foreach 的降低

`foreach` 沿用 `span` 借用，在循环前取得地址和长度。循环头比较当前下标和长度，成功分支生成元素地址。元素绑定借用这个地址，匹配本轮下标和同一源局部变量的下标表达式复用该地址，例如 `foreach (i, item in items)` 中的 `items[i]`。`items[i + 1]` 和其他对象的访问仍然各自检查。

前端用受管初始化的作用域记录阻止控制流从外部跳过借用，`goto` 或 `case` 跳入循环体时报错。退出本轮时清理循环体拥有的局部对象，元素本身仍由原所有者管理。

下面是[构建清单](/tools/build-manifest/)中 `heap.ccx` 的 `sum` 函数为 `aarch64-macos-lp64` 生成的 IR。`b1` 是循环头，`b2` 计算元素地址并执行循环体，`b3` 递增下标：

```text
local func @ccx.module.example.heap.sum(%a0: byval(16, 8)) -> i32 abi 7682094565368322243 {
b0:
  %v1 = alloc 4, 4
  store i32 %v1, 0, align 4
  %v2 = load ptr %a0, align 8
  %v3 = ptradd %a0, 8
  %v4 = load i64 %v3, align 8
  br b1(0)
b1(%v5: i64):
  %v6 = cmp lt.u i64 %v5, %v4
  cbr i32 %v6, b2, b4
b2:
  %v8 = mul.wrap.i64 %v5, 4
  %v9 = ptradd %v2, %v8
  %v10 = load i32 %v1, align 4
  %v11 = load i32 %v9, align 4
  %v12 = add.wrap.i32 %v10, %v11
  store i32 %v1, %v12, align 4
  br b3
b3:
  %v7 = add.wrap.i64 %v5, 1
  br b1(%v7)
b4:
  %v13 = load i32 %v1, align 4
  ret %v13
}
```

## 受管模块的宿主 C 投影

可达模块使用受管类型或 `foreach` 时，`ccx build --emit=host-c` 不再按源码做文本投影，而是从验证后的 IR 生成一个包含全部已选模块的 C 编译单元：

- 标签和块参数传递沿用 IR 控制流。
- 所有权转交、逆序清理和越界陷入使用前端已生成的操作。
- CCX 模块内的聚合参数通过独立副本传递，普通 C ABI 聚合由宿主编译器按目标的大小和对齐分类。
- 生成的 `#line` 保留操作的源码位置。

这条路径不写 `.deps.h`，也只接受 `-O0`。

```sh
make
./ccx build examples/managed_heap_macos.build --emit=host-c -o build/managed-heap.c
clang -std=c11 build/managed-heap.c -o build/managed-heap-host
./build/managed-heap-host
```

```text
dynamic buffer and writable slice passed
initialized records and nested foreach passed
owning references and weak observation passed
heap fields and recursive cleanup passed
```

macOS 回归 [`tests/language/managed_heap_macos.sh`](https://github.com/ccx-lang/ccx/blob/main/tests/language/managed_heap_macos.sh) 用 Clang 编译投影，在 ARM64 和 x86-64 上对比宿主 C 与原生程序的正常退出、清理顺序和陷入结果，并执行普通 C 对象互操作及正反例。Linux 宿主的 `check.sh` 用 `clang -std=c11 -O2 -Wall -Wextra -Wpedantic -Werror` 编译自定义分配器夹具的投影并运行。

## 性能基准

在 Apple Silicon macOS 上，三个基准都用 `-O1` 构建，结果以 TSV 写到标准输出。

```sh
./ccx build benchmarks/managed_heap_macos.build -O1 -o build/managed-heap-benchmark
./build/managed-heap-benchmark
./ccx build benchmarks/heap_handles_macos.build -O1 -o build/heap-handle-benchmark
./build/heap-handle-benchmark
./ccx build benchmarks/heap_shrink_macos.build -O1 -o build/heap-shrink-benchmark
./build/heap-shrink-benchmark
```

| 基准 | 内容 |
| --- | --- |
| [`managed_heap.ccx`](https://github.com/ccx-lang/ccx/blob/main/benchmarks/managed_heap.ccx) | 4 KiB 和 64 KiB 的分配、纯遍历、分配加遍历三组。列 `malloc_ms`、`heap_for_ms`、`span_for_ms`、`heap_foreach_ms`、`span_foreach_ms` 分别对应 `malloc` 加指针循环、堆下标循环、`span` 下标循环和两种 `foreach`。遍历统一写入两个字段、读回并核对校验和，`malloc` 以实际分配长度限制下标。计入分配时各组都清零并释放内存。分配组只测前两列，`heap_for_ms` 表示 `heap` 的分配、清零和释放时间 |
| [`heap_handles.ccx`](https://github.com/ccx-lang/ccx/blob/main/benchmarks/heap_handles.ccx) | 句柄解析。同时存活的句柄从 1 个逐步增加到 2,097,152 个，每组分别测单句柄重复访问、顺序访问和固定种子打乱顺序后的访问。每个用例执行 4,194,304 次解析，换算为每次解析的纳秒数。计时只包含查找、校验和取得载荷地址。对 1,048,576 和 2,097,152 个活句柄的表，另测只访问前 4,096 个句柄，区分表的总规模与实际访问范围 |
| [`heap_shrink.ccx`](https://github.com/ccx-lang/ccx/blob/main/benchmarks/heap_shrink.ccx) | 句柄表缩容。先填满一张表，再按 `tail`、`shuffled_tail`、`shuffled_all` 三种顺序释放到只剩 4,096 个句柄，输出保留的最高槽号、缩容前后的容量和元数据字节数，以及批量释放、首次满足缩容条件的单次释放和后续槽位复用的耗时。`shuffled_all` 还做 128 轮替换，每轮随机释放 512 个对象后补上 512 个，`*_after_churn` 和 `churn_*` 列记录替换后的状态与耗时 |

每个用例预热一次，再取五次测量的中位数。分配基准的单位是毫秒，其余两个是纳秒。比较不同实现时，要对齐计时区间、清零语义和每次下标访问的边界检查。

## 回归测试

| 用例 | 覆盖 |
| --- | --- |
| [`tests/native/support/managed_heap.ccx`](https://github.com/ccx-lang/ccx/blob/main/tests/native/support/managed_heap.ccx) | 句柄表的原生单测：槽位复用、旧句柄失效、缩容与重新扩容、缩容失败和嵌套析构 |
| [`tests/language/managed_heap_macos.sh`](https://github.com/ccx-lang/ccx/blob/main/tests/language/managed_heap_macos.sh) | macOS 源码回归与宿主 C 对拍 |
| [`tests/language/managed_heap_allocator.build`](https://github.com/ccx-lang/ccx/blob/main/tests/language/managed_heap_allocator.build) | 自定义分配器夹具：分配失败、跨模块返回受管结构体、`span` 借用、引用复制、弱引用提升与过期、逆序释放。在三个 Linux 目标和 Windows x64 PE 上执行，[`tests/virt/managed_heap.build`](https://github.com/ccx-lang/ccx/blob/main/tests/virt/managed_heap.build) 在 RV64 `virt` 上运行同一夹具 |
| [`tests/wasm.sh`](https://github.com/ccx-lang/ccx/blob/main/tests/wasm.sh) | `wasm32-none` 上数组视图的 32 位布局与越界陷入 |

修改句柄表、受管赋值、堆初始化、下标范围推断或宿主 C 投影时，[AGENTS.md](https://github.com/ccx-lang/ccx/blob/main/AGENTS.md#契约与回归防护) 列出了各自要补的用例，例如槽位复用后旧句柄仍无效、清理回调使表搬迁、用预填非零字节的分配器检查初始化。CI 中的位置见[参与开发](/internals/contributing/)。
