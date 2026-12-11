---
title: 受管堆与借用
description: heap 与 weak heap 句柄的分配、所有权与观察，span 借用、访问检查、生命周期与清理、受管结构体、函数接口和首版限制。
sources:
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - MEMORY_PRIMITIVES_DESIGN.md#所有权与观察引用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - LANGUAGE_PLAN.md#当前优先项受管堆和借用
  - DESIGN.md#受管堆运行时
  - examples/managed_heap.ccx
  - tests/language/heap_language.ccx
  - tests/language/managed_heap_macos.sh
  - src/c.ccx
sourceCommit: befacc2
---

本页规定受管堆和借用：`heap T` 分配并持有堆对象，`weak heap T` 观察堆对象，`span T` 借用一段连续元素。`foreach` 语句的完整规则见[语句](/reference/statements/#foreach)。

用到堆分配的示例需要在构建清单中加入运行时模块，见[构建与运行时](#构建与运行时)。只用 `span` 借用普通数组的示例可以单文件编译。

## 概览

| 写法 | 含义 |
| --- | --- |
| `heap T` | 拥有型引用。持有分配的一份引用，最后一份引用释放时清理对象 |
| `weak heap T` | 观察引用。记录分配的身份，不改变强引用计数 |
| `span T`、`span const T` | 借用一段连续元素，不表示所有权 |

- `T` 是元素类型。一次分配包含若干个 `T` 元素，句柄引用整段元素。
- `heap T` 和 `weak heap T` 句柄都占 8 字节。句柄不是指针，元素地址只在编译器生成的访问和借用内部解析。
- 空句柄表示没有分配。零长度分配和分配失败都得到空句柄。
- 访问和借用检查句柄与下标，越界在运行时陷入。编译期能确定的越界直接报错。

## 语法

```text
heap-prefix     = [ "weak" ] "heap" ;
heap-type       = heap-prefix element-type ;
allocation      = "heap" element-type identifier
                  ( "[" assignment-expression "]"
                  | "[" integer-constant-expression "]" "=" braced-initializer ) ";" ;
heap-local      = heap-type identifier [ "=" assignment-expression ] ";" ;
span-local      = "span" element-type identifier "=" assignment-expression ";" ;
span-parameter  = "span" element-type [ identifier ] ;
```

- `element-type` 使用普通的类型说明符，可以带限定符、结构体 tag 和 `typedef` 名，例如 `heap const struct Pair`。
- 限定符属于元素类型，写在 `heap` 或 `span` 之后。`const heap int data;` 报错 `place qualifiers before the element type`。
- 元素类型须是完整的对象类型。`void`、数组类型（包括数组的 `typedef` 名）、函数类型和受管类型报错 `managed type requires a complete element object type`。
- 结构体字段和返回类型写 `heap-type`，例如 `heap int data;`。返回类型不写长度，长度来自实际返回的分配。
- 局部的分配声明和句柄声明只声明一个名字。`heap int a[1], b[1];` 报错 `expected token: ;`。
- 声明符只能是名字。`heap int *p;` 报错 `expected identifier: *`。元素是指针时先命名指针类型，例如 `typedef int *IntPtr;`，再写 `heap IntPtr p[n];`。

### 前缀的识别

- `heap`、`weak` 和 `span` 不是关键字。它们只在允许类型说明符的位置、且后面能开始一个元素类型时作为前缀。`weak` 还须紧跟 `heap`。
- 首个单词绑定到可见的 `typedef` 名时，按原有类型名解析。
- 其他位置按普通名字处理，例如 `int heap;`、`obj.span` 和 `span(x)` 调用。见[源文件与词法](/reference/lexical/#关键字)。

## 分配

- `heap T name[n];` 分配 `n` 个零初始化的元素，`name` 持有第一份拥有型引用。
- 分配声明只用于自动局部对象，也可以写在 `for` 的首项。
- `[n]` 只决定载荷长度。`n` 是整数表达式，可以在运行时取值，常量和变量长度得到相同的句柄类型。
- 长度表达式只求值一次。先检查长度非负且目标能表示所需尺寸，再计算 `n * sizeof(T)`。编译期已知的无效长度报错，例如 `heap int data[-1];` 报错 `heap allocation size is out of range`。其余尺寸错误在运行时陷入。
- 零长度分配和分配失败都得到空句柄。分配成功且没有初值时，整个载荷置零。
- `heap T name;` 和 `weak heap T name;` 声明空句柄。用 `=` 接收已有的引用，例如 `heap int data = make(8);`。
- `weak heap T name[n];` 报错 `weak heap cannot allocate storage`。
- 普通的 `int data[8];` 仍声明定长数组。

```ccx title="basics.ccx"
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

`count++` 只求值一次，分配 3 个元素。`make(0)` 返回空句柄。

## 花括号初始化

- `heap T name[N] = {...};` 按普通数组的花括号初始化规则写入初值，见[声明与初始化](/reference/declarations/#初始化)。
- `N` 须是正的整型常量表达式。`heap int data[n] = {1};` 报错 `expected integer constant expression: n`，长度为零报错 `heap allocation initializer requires a positive bound`。
- 分配成功后直接写入初值。省略的元素和字段补零，初值过多报错 `too many array initializers`。
- 初值须写花括号。`heap int data[2] = 42;` 报错 `heap allocation initializer requires braces`。字符元素可以写 `{"ccx"}`。
- 初值表达式在句柄变量绑定之前求值，不能引用正在声明的名字。分配失败时句柄为空，初值表达式跳过求值。
- 元素类型带 `const` 时，元素在初始化后只读。赋值报错 `assignment requires a modifiable lvalue`。

```ccx
module example.heap_init;

struct Pair {
    int first;
    int second;
};

int main(void) {
    heap const struct Pair pairs[3] = {{1, 20}, {2, 22}};
    heap const char label[8] = {"ccx"};
    if (!pairs || !label)
        return 1;
    if (pairs[1].second != 22 || pairs[2].first != 0 || pairs[2].second != 0)
        return 2;
    return label[2] == 'x' && label[3] == 0 ? 0 : 3;
}
```

## 拥有型引用与观察引用

初始化和赋值采用同一组规则：

| 左侧 | 右侧 | 结果 |
| --- | --- | --- |
| `heap T` | `heap T` 左值 | 复制一份拥有型引用，源仍可用。源为空时结果也为空 |
| `heap T` | `heap T` 的函数返回值 | 接收返回的那份拥有型引用 |
| `heap T` | `weak heap T` | 分配存活时取得一份拥有型引用，空或失效时得到空句柄 |
| `weak heap T` | `heap T` 左值 | 记录该分配的身份，强引用计数保持原值 |
| `weak heap T` | `weak heap T` | 复制观察引用 |

- 两侧的元素类型及其限定符须完全相同，否则报错 `heap assignment requires a compatible element type`。`heap int` 也不能转为 `heap const int`。
- 从 `heap T` 建立 `weak heap T` 时，右侧须是具名的所有者。用拥有型返回值初始化报错 `weak heap requires a named owner`。
- 受管赋值须是独立的表达式语句。先求右值并取得新引用，再定位左侧、释放旧值并写入新值，自赋值也按这个顺序执行。嵌入条件运算、逗号表达式或连等赋值时报错 `managed assignment must be a standalone statement`。
- `?:` 不能选择受管对象，报错 `conditional cannot select a managed object`。
- 拥有型返回值须被接收。单独调用返回 `heap T` 的函数报错 `managed owner cannot be discarded`。
- 句柄之间不能比较，`==` 报错 `unsupported comparison operand types`。

```ccx
module example.heap_owners;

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

内层块结束时，`owner`、`copy` 和 `data` 依次释放各自的引用，最后一份释放时清理分配。此后 `observer` 失效，提升得到空句柄。

### 返回拥有型引用

- `return name;` 返回具名所有者时，转交当前引用并清空源变量，随后按原顺序清理其他局部对象。
- 直接返回同类型的调用结果可以转发所有权。
- 返回值的类型须与声明的返回类型相同，否则报错 `heap return requires the declared heap type`。需要提升或降为观察引用时，先用对应类型的局部变量接收，再返回该变量。
- 不能从借用的元素中转交所有权。`return nodes[0].data;` 报错 `cannot transfer ownership out of a borrowed element`。先复制到局部 `heap` 变量再返回。

## 空句柄与条件测试

- 句柄可以用于条件：`if`、`while`、`do` 和 `for` 的条件，`!`、`&&` 和 `||` 的操作数，以及 `?:` 的第一个操作数。句柄也可以转换为 `bool`。
- `heap T` 非空时为真。`weak heap T` 在分配仍然存活时为真。
- 拥有型返回值要先存入变量再测试，否则报错 `store a heap return before testing it`。
- `weak heap T` 不能取下标或借用。访问元素前先写 `heap T owner = observer;`，再检查 `owner`。对观察引用取下标报错 `weak heap must be promoted before accessing elements`。
- 句柄不能转换为整数或指针。显式转换报错 `unsupported scalar cast`，隐式转换报错 `incompatible C types`。

## `span` 借用

- `span T` 借用一段连续元素，`span const T` 只读借用。视图记录元素地址和个数，不持有所有权。
- 视图可以从以下来源构造：
  - 具名数组，包括文件作用域的数组，以及局部结构体或堆元素中的数组字段。
  - 具名的 `heap T` 局部变量，或局部结构体中的 `heap T` 字段。
  - 已有视图，包括 `span_sub` 的结果。
  - 字符串字面量，只能借给 `span const char`，长度包括末尾的零字节。
- 其他来源报错 `span requires a stable array or heap owner`，例如指针、数组形参、多维数组的内层行、拥有型返回值、`weak heap T` 和堆元素中的 `heap T` 字段。堆元素中的 `heap T` 字段可以先复制到局部 `heap T` 变量再借用。
- 元素类型须相同。可写视图可以转为只读视图，反向转换报错 `span element types or qualifiers do not match`。`span char view = "ccx";` 也报这个错误。
- `span` 只能作自动局部变量和函数形参。局部视图须初始化，`span int view;` 报错 `expected token: =`。绑定范围在所在块中固定，再次赋值报错 `span binding cannot be reassigned`。
- 局部视图的借用持续到所在块结束。借用期间可以复制根对象的拥有型引用，替换或返回根对象报错 `heap owner is borrowed by a local span: view`。
- 直接传给 `span` 形参的借用在调用返回时结束。下例的 `grow` 接收视图并返回拥有型引用，`data = grow(data);` 先借用、再替换。

```ccx
module example.spans;

static int sum(span const int values) {
    int total = 0;
    for (unsigned long i = 0; i < span_size(values); ++i)
        total += values[i];
    return total;
}

static heap int grow(span const int old) {
    heap int next[span_size(old) + 1];
    if (next)
        for (unsigned long i = 0; i < span_size(old); ++i)
            next[i] = old[i];
    return next;
}

int main(void) {
    int array[3] = {1, 2, 3};
    heap int data[2] = {20, 21};
    if (!data || sum(array) != 6)
        return 1;
    {
        span int tail = span_sub(data, 1, 1);
        span const int all = data;
        tail[0] += 1;
        if (sum(all) != 42)
            return 2;
    }
    data = grow(data);
    if (!data || span_size(data) != 3 || data[2] != 0)
        return 3;
    span const char text = "ccx";
    return span_size(text) == 4 && text[3] == 0 ? 0 : 4;
}
```

`tail` 和 `all` 的借用在内层块结束时结束，之后才能替换 `data`。

## `span_size` 与 `span_sub`

- `span_size(x)` 返回元素个数。`x` 可以是视图或具名的 `heap T` 所有者，空所有者返回 0。结果类型与 `sizeof` 相同，见[数据布局](/reference/types/#数据布局)。其他操作数报错 `span_size requires a span or named heap owner`。
- `span_sub(s, start, count)` 从 `s` 构造子视图。`s` 可以是任何能构造视图的来源，子视图沿用其元素类型。
- `span_sub` 检查 `start` 和 `count` 都非负，并检查 `start <= len` 和 `count <= len - start`。`start == len` 时得到零长度视图。
- 编译期已知的无效范围报错 `span subrange is out of bounds` 或 `negative span subrange bound`，其余在运行时陷入。
- 二者是内建名称，不是关键字。同名的函数或变量可见时，这些名字按普通名字解析。

只借用普通数组时不调用堆运行时，下例可以单文件编译：

```ccx
module example.array_views;

static int sum(span const int values) {
    int total = 0;
    for (unsigned long i = 0; i < span_size(values); ++i)
        total += values[i];
    return total;
}

int main(void) {
    int data[4] = {1, 2, 3, 4};
    span int view = data;
    span int middle = span_sub(view, 1, 2);
    middle[0] = 20;
    span const char text = "ccx";
    if (data[1] != 20 || span_size(middle) != 2 || span_size(span_sub(view, 4, 0)) != 0)
        return 1;
    return sum(data) == 28 && span_size(text) == 4 ? 0 : 2;
}
```

## 访问检查与陷入

- `data[i]` 访问第 `i` 个元素，可以继续访问字段，例如 `points[i].x`。下标须是整数。
- 每次访问检查当前句柄和下标，空句柄和越界下标在运行时陷入。
- 编译器在能确定长度时检查常量下标，复制拥有型引用时追溯源的长度：

| 写法 | 诊断 |
| --- | --- |
| `heap int data[2]; return data[2];` | `heap subscript is out of bounds` |
| `heap int data[2]; return data[-1];` | `negative heap subscript` |
| `heap int data[2]; heap int copy = data; return copy[2];` | `heap subscript is out of bounds` |
| `heap int data; return data[0];` | `heap subscript is out of bounds` |
| `int a[2] = {0}; span int view = a; return view[2];` | `span subscript is out of bounds` |

- 受管载荷不能形成裸指针：
  - 对句柄、受管结构体、堆元素或 `foreach` 元素取地址，报错 `cannot take the address of a managed object or element`。
  - 句柄不能做指针加减，例如 `*(data + 1)` 报错 `arithmetic requires integer operands: +`。
  - 堆元素中的数组字段不能退化为指针，报错 `heap array element cannot decay to a pointer`。
- 普通裸指针声明和 C ABI 不受这些规则影响。
- 拥有型返回值要先存入变量再取下标，否则报错 `store a heap return before indexing it`。

```ccx
module example.bounds;

int main(int argc, char **argv) {
    int data[2] = {1, 2};
    span int view = data;
    return view[argc + 1];
}
```

不带参数运行时 `argc` 为 1，下标 2 越界。在 Apple Silicon macOS 上，进程因 `SIGTRAP` 结束，shell 中的退出状态为 133。堆下标越界和运行时的无效分配长度同样陷入。

## 生命周期与清理

- 离开块时按声明逆序清理受管对象，释放 `heap T` 持有的引用。
- 最后一份拥有型引用释放时清理分配：先使句柄失效，再按下标逆序清理元素中的受管字段，最后归还载荷。此后指向它的观察引用提升失败。
- 普通块退出、`return`、`break`、`continue` 和离开作用域的 `goto` 都执行相应清理。`goto` 跳回受管声明之前时，也先清理已初始化的对象。
- 跳入受管对象的作用域并跳过其声明时报错。`goto` 报错 `goto skips managed initialization`，`case` 和 `default` 标号报错 `switch label skips managed initialization`。
- 拥有型引用构成的环须由程序拆开，回指可以用 `weak heap T` 表示。

```ccx
module example.goto_cleanup;

int main(void) {
    weak heap int previous;
    int rounds = 0;
again:
    if (previous)
        return 1;
    heap int temporary[1];
    previous = temporary;
    if (++rounds < 3)
        goto again;
    {
        heap int inner[1];
        previous = inner;
        goto done;
    }
done:
    return !previous && rounds == 3 ? 0 : 2;
}
```

每次跳回 `again` 时，上一轮的 `temporary` 已经释放。`goto done` 离开内层块时释放 `inner`。

## 受管结构体

含 `heap T` 或 `weak heap T` 字段，或按值包含这类结构体的结构体是受管结构体。

- 受管结构体可以作自动局部对象、结构体字段、堆元素和返回值。
- 未写初始化器的局部受管结构体，受管字段为空，普通字段沿用已有的初始化规则。
- 花括号初始化可以为受管字段写拥有型返回值或具名所有者。
- 受管结构体不能整体复制。用另一个对象初始化或赋值报错 `managed structure requires a matching owning return value`。可以用同类型的拥有型返回值初始化或替换，替换时先取得返回结果，再清理目标的旧值。
- 返回局部受管结构体或其中的受管结构体字段时，转交被返回值中的全部所有权，源中对应的字段清空。未转交的字段仍参与退出清理。
- 拥有型返回值要先存入变量再访问字段，否则报错 `store the managed return before accessing its fields`。
- 清理按字段声明的逆序进行。堆中的受管元素按下标逆序清理，每个元素内按字段逆序。

```ccx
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
    struct Buffer empty;
    if (empty.data)
        return 1;
    empty.data = make(1);
    weak heap int first;
    {
        struct Buffer buffer = make_buffer(2);
        first = buffer.data;
        if (!first || buffer.tag != 7 || span_size(buffer.data) != 2)
            return 2;
        buffer = make_buffer(3);
        if (first || span_size(buffer.data) != 3)
            return 3;
        first = buffer.data;
    }
    return !first && span_size(empty.data) == 1 ? 0 : 4;
}
```

`buffer = make_buffer(3);` 替换时释放旧的 `data`，块结束时释放新的 `data`。

## 函数接口

- 形参可以是 `span T` 或 `span const T`。调用期间借用实参，调用方保留所有权。实参可以是能构造视图的任何来源。
- 返回类型可以是 `heap T`、`weak heap T` 或受管结构体。
- `heap T`、`weak heap T` 和受管结构体不能作形参，报错 `managed owners cannot be parameters`。
- 带 `span` 形参或受管返回值的函数采用 CCX 模块接口，可以导出，只能直接调用。形成这类函数指针时报错 `span parameter requires a direct function` 或 `managed return requires a direct function`。
- 这些类型不能出现在 `extern "C"` 签名中，见 [C 链接](/reference/c-linkage/#受管类型)。

## 首版限制

| 写法 | 诊断 |
| --- | --- |
| 文件作用域的句柄 `heap int global;` | `heap owner must be an automatic local` |
| `static` 句柄、`static` 视图，文件作用域或 `static` 的受管结构体 | `managed object must be an automatic local` |
| 文件作用域的 `span` 对象，`span` 返回类型 | `span can only be a local or a parameter` |
| `span` 字段 | `span cannot be a structure field` |
| 句柄的普通数组，例如字段 `heap int items[2];` | `heap allocation is only allowed in a local declaration` |
| 受管结构体的普通数组 | `arrays of managed structures require heap storage` |
| 含受管字段的联合体 | `union cannot contain a managed field` |
| 指向受管结构体的裸指针 | `raw pointer to a managed structure is not allowed` |
| 受管结构体整体复制 | `managed structure requires a matching owning return value` |
| 句柄或受管结构体作形参 | `managed owners cannot be parameters` |
| `typedef heap int Owner;` | `heap return requires an ordinary CCX function` |
| `typedef span int View;` | `span can only be a local or a parameter` |
| 为受管结构体定义方法 | `methods on managed structures are not supported yet` |
| 在堆元素上调用方法 | `method cannot borrow a heap element yet` |

受管类型进入 C ABI 签名的诊断见 [C 链接](/reference/c-linkage/#受管类型)。

## 单线程

- 句柄表和强引用计数首版由单线程访问。
- 裸机的中断处理程序或其他 CPU 若要访问同一张句柄表，需要额外的并发设计。

## `foreach`

- `foreach (item in items)` 从前向后遍历 `span` 或强堆所有者。`foreach (i, item in items)` 同时绑定从零开始的只读下标，类型为 `unsigned long long`。
- 范围表达式进入循环时求值一次，空范围跳过循环体。
- `item` 借用当前元素，作用域限于本轮。写入可修改的元素会更新原存储。
- 迭代期间源对象保持借用。循环体中替换或返回被遍历的所有者报错 `heap owner is borrowed by foreach`。
- 离开本轮时清理循环体拥有的局部对象，元素本身仍由原所有者管理。

完整规则和示例见[语句](/reference/statements/#foreach)。

## 构建与运行时

堆分配调用运行时模块。模块的源码在 ccx 仓库的 [runtime/](https://github.com/ccx-lang/ccx/tree/main/runtime) 目录，构建清单登记它们，并用 `link` 把调用入口和分配器纳入构建。

| 模块 | 文件 | 作用 |
| --- | --- | --- |
| `runtime.managed_heap` | `managed_heap.ccx` | 句柄表和引用计数 |
| `runtime.heap_abi` | `heap_abi.ccx` | 编译器生成的调用入口 |
| `runtime.heap_clear` | `heap_clear_darwin.ccx` 或 `heap_clear.ccx` | 清零没有初值的分配。macOS 宿主清单使用 libSystem 的 `memset`，裸机或自定义分配器清单可以使用按字清零的实现 |
| 分配器 | macOS 可用 `heap_hosted.ccx` | 实现 `__ccx_heap_resize` |

分配器实现以下接口：

```ccx
extern "C" void *__ccx_heap_resize(void *memory, unsigned long long size);
```

空地址和正大小分配新块，大小为零释放原块，扩容失败保留原块并返回空地址。正大小的结果满足目标支持的对象对齐。`runtime.heap_hosted` 在 macOS 上通过 `realloc` 和 `free` 实现这个接口。

在 Apple Silicon macOS 上构建[分配](#分配)一节的 `basics.ccx`：把四个运行时文件复制到项目的 `runtime/` 目录，再写清单。

```text title="heap.build"
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear_darwin.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module runtime.heap_hosted runtime/heap_hosted.ccx
module example.heap_basics basics.ccx
link runtime.heap_abi
link runtime.heap_hosted
entry example.heap_basics
```

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx build heap.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o basics
./basics; echo $?    # 0
```

本页其他用到堆分配的示例，把清单最后的模块和 `entry` 换成对应的模块即可。

- 不加运行时模块、直接单文件编译时，链接报告 `undefined Mach-O symbol: __ccx_heap_allocate`。缺少分配器时报告 `undefined Mach-O symbol: __ccx_heap_resize`。
- 使用受管类型的清单可以用 `ccx build --emit=host-c` 把已选模块投影为一个 C 编译单元。

清单格式见[构建清单](/tools/build-manifest/)，命令选项见 [ccx 命令行](/tools/cli/)。

## 平台支持

- macOS（`aarch64-macos-lp64`、`x86-64-macos-lp64`）可以使用仓库提供的宿主分配器 `runtime.heap_hosted`，见 [macOS](/targets/macos/)。
- Linux、Windows x64 和 RV64 裸机由清单提供实现 `__ccx_heap_resize` 的分配器模块。裸机在第一次分配前准备好分配器。见 [Linux](/targets/linux/)、[Windows](/targets/windows/) 和[裸机](/targets/bare-metal/)。
- WebAssembly 当前可以在函数内用 `span` 借用普通数组。`span` 形参需要聚合参数支持，堆运行时需要通过函数指针调用分配器和清理函数，这些用法受当前后端能力限制。`span` 形参报错 `unsupported WebAssembly lowering: ...: aggregate parameter`。见 [WebAssembly](/targets/wasm/)。
