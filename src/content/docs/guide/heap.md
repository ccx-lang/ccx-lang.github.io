---
title: 堆内存与借用
description: 用 heap 分配堆内存，用 weak heap 观察对象，用 span 借用数据，用 foreach 遍历元素。
sidebar:
  label: 4. 堆内存与借用
sources:
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - MEMORY_PRIMITIVES_DESIGN.md#所有权与观察引用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
sourceCommit: befacc2
---

CCX 的数组是定长的，长度要在编译期确定。需要运行时才确定长度的数据时用受管堆：`heap` 持有分配，离开作用域自动释放，不用手写 `free`。

三个写法分工明确：

| 写法 | 含义 |
| --- | --- |
| `heap T` | 拥有型引用。持有一份引用，最后一份释放时清理对象 |
| `weak heap T` | 观察引用。记录分配的身份，不延长生命周期 |
| `span T`、`span const T` | 借用一段连续元素，不表示所有权 |

句柄不是指针：不能做指针运算，不能与整数或指针互转，也不能取元素的地址。元素地址只在编译器生成的访问内部解析，每次访问都检查句柄和下标。

## 先从不分配的部分开始

`span` 可以借用普通数组，`foreach` 遍历它。这两样不碰堆运行时，**单文件就能编译运行**：

```ccx title="views.ccx"
module example.views;

static int sum(span const int values) {
    int total = 0;
    foreach (value in values)
        total += value;
    return total;
}

int main(void) {
    int data[4] = {1, 2, 3, 4};
    span int view = data;
    span int middle = span_sub(view, 1, 2);
    middle[0] = 20;
    span const char text = "ccx";
    if (data[1] != 20 || span_size(middle) != 2)
        return 1;
    return sum(data) == 28 && span_size(text) == 4 ? 0 : 2;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe views.ccx -o views
./views; echo $?    # 0
```

要点：

- `span int view = data;` 借用整个数组，写视图就是写原数组，所以 `data[1]` 变成 20。
- `span_sub(view, 1, 2)` 取子视图：从下标 1 起、2 个元素。`span_size` 返回元素个数。
- 可写视图能转成 `span const`，反过来不行。字符串字面量只能借给 `span const char`，长度含末尾零字节，所以 `"ccx"` 是 4。
- `span` 只能作局部变量和函数形参，必须初始化，绑定后不能再赋值。
- 把数组直接传给 `span` 形参（如 `sum(data)`）时，借用在调用返回时结束；局部视图的借用持续到所在块结束。

`foreach` 可以同时绑定下标，下标从 0 开始、只读：

```ccx title="foreach_index.ccx"
module example.foreach_index;

int main(void) {
    int data[4] = {1, 2, 3, 4};
    span int view = data;
    foreach (i, item in view)
        item += (int)i;
    return data[0] == 1 && data[1] == 3 && data[2] == 5 && data[3] == 7 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe foreach_index.ccx -o foreach_index
./foreach_index; echo $?    # 0
```

`item` 借用当前元素，写它就是写原存储。范围表达式进入循环时只求值一次，空范围跳过循环体。

## 分配堆内存

`heap T name[n];` 分配 `n` 个零初始化的元素，`n` 可以是运行时求值的表达式：

```ccx title="heap_basics.ccx"
module example.heap_basics;

static heap int make(unsigned count) {
    heap int data[count];
    return data;
}

int main(void) {
    unsigned count = 3;
    heap int data[count++];
    heap int empty = make(0);
    if (!data || count != 4 || span_size(data) != 3)
        return 1;
    data[2] = 42;
    if (data[0] != 0 || empty || span_size(empty) != 0)
        return 2;
    return sizeof data == 8 && data[2] == 42 ? 0 : 3;
}
```

- 长度表达式只求值一次：`count++` 让 `count` 变成 4，分配的是 3 个元素。
- 分配成功且没写初值时整个载荷置零，所以 `data[0]` 是 0。
- 零长度分配和分配失败都得到**空句柄**。句柄可以直接用在条件里，`!data` 就是「分配失败」。
- `sizeof data` 是 8——句柄本身的大小，不是载荷大小。载荷长度用 `span_size`。
- `return data;` 把这份拥有型引用转交给调用方，源变量随即清空。

也可以给分配写花括号初值，此时长度须是正的整型常量表达式：

```ccx
heap int items[3] = {1, 2, 3};
heap const char label[8] = {"ccx"};
```

### 构建需要运行时模块

堆分配由运行时模块实现，所以**用到 `heap` 的程序要用构建清单**，不能单文件编译。把 ccx 仓库 [runtime/](https://github.com/ccx-lang/ccx/tree/main/runtime) 里的四个文件复制到项目的 `runtime/` 目录，再写清单：

```text title="heap.build"
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear_darwin.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module runtime.heap_hosted runtime/heap_hosted.ccx
module example.heap_basics heap_basics.ccx
link runtime.heap_abi
link runtime.heap_hosted
entry example.heap_basics
```

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx build heap.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o heap_basics
./heap_basics; echo $?    # 0
```

本章后面用到 `heap` 的示例，把清单最后那行模块和 `entry` 换成对应的模块即可。四个模块的分工、其他平台的分配器要求见[构建与运行时](/reference/heap/#构建与运行时)，清单格式见[多模块项目与构建清单](/guide/build-manifest/)。

不加运行时模块直接单文件编译会报错，诊断直接点明缺什么：

```text
heap operations require ccx build with a manifest linking runtime.heap_abi and an allocator
```

## 所有权与观察

复制拥有型引用会**增加一份引用**，源仍然可用；观察引用不增加计数，用之前要先提升成拥有型引用：

```ccx title="owners.ccx"
module example.owners;

int main(void) {
    weak heap int observer;
    {
        heap int data[2] = {20, 22};
        heap int copy = data;
        observer = data;
        heap int owner = observer;
        if (!copy || !owner || data[0] + copy[1] != 42)
            return 1;
    }
    heap int expired = observer;
    return !observer && !expired ? 0 : 2;
}
```

```sh
ccx build owners.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o owners
./owners; echo $?    # 0
```

逐行看生命周期：

- `heap int copy = data;` 复制一份拥有型引用，两个变量都能用。
- `observer = data;` 只记录身份，强引用计数不变。
- `heap int owner = observer;` 从观察引用提升出第三份拥有型引用。分配已释放时提升得到空句柄。
- 内层块结束时按声明逆序释放 `owner`、`copy`、`data`。最后一份释放时清理分配。
- 此后 `observer` 失效，`!observer` 为真，提升出的 `expired` 也是空句柄。

几条容易踩的规则：

- 观察引用**不能直接取下标或借用**，必须先 `heap T owner = observer;` 再检查 `owner`。
- 两侧元素类型及限定符须完全相同，`heap int` 不能转成 `heap const int`。
- 受管赋值必须是独立的表达式语句，不能嵌进条件、逗号表达式或连等赋值。
- 返回拥有型引用的函数，返回值必须被接收，不能丢弃。
- 句柄之间不能用 `==` 比较，只能各自做布尔测试。

`foreach` 也能直接遍历堆所有者：

```ccx title="foreach_heap.ccx"
module example.foreach_heap;

int main(void) {
    heap int items[3] = {1, 2, 3};
    int total = 0;
    foreach (i, item in items)
        total += item * (int)(i + 1);
    return total == 14 ? 0 : 1;
}
```

```sh
ccx build foreach_heap.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o foreach_heap
./foreach_heap; echo $?    # 0
```

迭代期间源对象保持借用，循环体里不能替换或返回被遍历的所有者。

## 结构体持有堆对象

含 `heap` 或 `weak heap` 字段的结构体叫受管结构体。它可以作局部对象、字段、堆元素和返回值，但**不能整体复制**——只能用同类型的拥有型返回值初始化或替换：

```ccx title="records.ccx"
module example.records;

struct Buffer {
    heap int data;
    int tag;
};

static heap int make(unsigned count) {
    heap int data[count];
    return data;
}

static struct Buffer make_buffer(unsigned count) {
    struct Buffer buffer = {make(count), 7};
    return buffer;
}

int main(void) {
    weak heap int first;
    {
        struct Buffer buffer = make_buffer(2);
        first = buffer.data;
        if (!first || buffer.tag != 7 || span_size(buffer.data) != 2)
            return 1;
        buffer = make_buffer(3);
        if (first || span_size(buffer.data) != 3)
            return 2;
        first = buffer.data;
    }
    return !first ? 0 : 3;
}
```

```sh
ccx build records.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o records
./records; echo $?    # 0
```

清理顺序是这段的关键：

- `buffer = make_buffer(3);` 先取得新的返回值，再释放旧的 `data`，所以观察引用 `first` 立刻失效。
- 块结束时释放新的 `data`，`first` 再次失效。
- 清理按字段声明的**逆序**进行；堆中的受管元素按下标逆序清理，每个元素内再按字段逆序。
- 未写初始化器的局部受管结构体，受管字段为空。
- 返回局部受管结构体时转交其中全部所有权，源里对应字段清空。

受管结构体目前不能定义方法，也不能在堆元素上调用方法，见[结构体与方法](/guide/structs-and-methods/#当前限制)。

## 访问检查与陷入

每次访问都检查句柄和下标。编译期能确定的越界直接报错，其余在运行时陷入：

```ccx title="bounds.ccx"
module example.bounds;

int main(int argc, char **argv) {
    int data[2] = {1, 2};
    span int view = data;
    return view[argc + 1];
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe bounds.ccx -o bounds
./bounds; echo $?    # 133
```

不带参数运行时 `argc` 是 1，下标 2 越界。在 Apple Silicon macOS 上进程因 `SIGTRAP` 结束，shell 看到的退出状态是 133。堆下标越界、运行时的无效分配长度同样陷入。

编译期能确定时会更早报错，例如 `heap int data[2]; return data[2];` 报 `heap subscript is out of bounds`，负下标报 `negative heap subscript`。复制拥有型引用时编译器会追溯源的长度，所以 `copy[2]` 同样报错。

## 首版限制

受管堆是开发版的新能力，有几处限制值得先知道：

- 句柄和受管结构体只能作**自动局部对象**，不能是文件作用域或 `static`。
- 句柄不能作函数形参，只能作返回值；`span` 可以作形参。
- 受管类型不能用 `typedef` 命名，不能组成普通数组，不能进 `extern "C"` 签名。
- 受管结构体不能整体复制，不能定义方法。
- 句柄表和引用计数目前按单线程访问。

每条限制对应的诊断见[首版限制](/reference/heap/#首版限制)，演进计划见[路线图](/project/roadmap/)。

## 下一步

- [模块](/guide/modules/)：把堆相关的代码拆成模块，导出接口。
- [多模块项目与构建清单](/guide/build-manifest/)：清单的完整写法与缓存。
- [受管堆与借用](/reference/heap/)：本章所有规则的完整定义。
