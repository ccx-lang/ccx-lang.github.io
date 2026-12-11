---
title: 类型与声明
description: 回顾与 C 相同的类型和声明，认识 CCX 采用的 C23 写法和更严格的检查。
sidebar:
  label: 2. 类型与声明
sources:
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#表达式与语句
sourceCommit: befacc2
---

CCX 的类型系统就是 C 的类型系统：整数、指针、数组、结构体、联合体、枚举和 `typedef` 都照原样保留，初始化写法也一样。本章讲三件事：哪些可以直接搬、哪些换成了 C23 拼写、哪些地方 CCX 比 C 更严格。

## 与 C 相同的部分

```ccx title="types_demo.ccx"
module example.types;

typedef unsigned long size_type;

enum Color { RED, GREEN = 5, BLUE };

struct Point {
    int x, y;
};

union Value {
    int number;
    char bytes[4];
};

int main(void) {
    int grid[2][3] = {{1, 2, 3}, {4}};
    int squares[] = {0, 1, 4, 9};
    struct Point p = {1, 2};
    struct Point copy = p;
    union Value v = {65};
    enum Color color = BLUE;
    const int *read_only = &p.x;
    size_type count = sizeof squares / sizeof squares[0];
    if (grid[1][0] != 4 || grid[1][2] != 0 || copy.y != 2)
        return 1;
    if (v.number != 65 || color != 6 || *read_only != 1 || count != 4)
        return 2;
    return 0;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe types_demo.ccx -o types_demo
./types_demo; echo $?    # 0
```

这段里的写法和 C 没有区别：

- 说明符组合、`const`/`volatile` 的位置、指针声明符都沿用 C，包括 `int (*row)[4]` 这样的数组指针和 `int (*callback)(int)` 这样的函数指针。
- 嵌套聚合逐级写花括号，省略的字段和元素补零，`{0}` 把任意聚合清零。
- 省略最外层长度时由初始化列表推导；内层长度不能省略。
- 联合体用列表初始化时针对第一个字段。
- 枚举常量是 `int`，没有显式值的取前一项加 1，所以 `BLUE` 是 6。
- 结构体可以整体复制，`struct Point copy = p;` 合法。

有几处 C 里常见但 CCX 不支持：数组不能整体赋值，不支持变长数组、位字段和指定成员初始化器。运行时才确定长度的元素序列用 `heap` 分配，见[堆内存与借用](/guide/heap/)。

完整规则见[类型](/reference/types/)与[声明与初始化](/reference/declarations/)。

## C23 拼写，不用头文件

`bool`、`true`、`false`、`static_assert`、`alignof`、`offsetof` 都是内建关键字，不需要 `#include`：

```ccx title="c23_demo.ccx"
module example.c23;

struct Header {
    unsigned char kind;
    unsigned int length;
};

static_assert(sizeof(struct Header) == 8, "header is 8 bytes");
static_assert(alignof(struct Header) == 4);
static_assert(offsetof(struct Header, length) == 4);

int main(void) {
    bool ready = 256;
    bool done = false;
    if (ready != true || done)
        return 1;
    return sizeof(bool) == 1 ? 0 : 2;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe c23_demo.ccx -o c23_demo
./c23_demo; echo $?    # 0
```

要点：

- `bool` 占一个字节，只保存 0 或 1。`bool ready = 256;` 得到 `true`，不是 256。
- 参与算术时按整型提升，`true + 1` 等于 2。
- `static_assert` 可以写在文件作用域、代码块和聚合定义中，消息可省略。条件为零时报错 `static assertion failed`，并显示消息。
- `alignof(type)` 和 `offsetof(type, member)` 的操作数要写括号里的完整类型名。`offsetof` 的成员路径支持嵌套字段和常量下标，例如 `header.length`、`words[2]`。
- 这三个查询都能参与整型常量表达式，可以用来定数组长度或枚举值。

旧拼写已经退役，写上会报错并提示新写法：

| 旧写法 | 现在写 |
| --- | --- |
| `_Bool` | `bool` |
| `_Static_assert` | `static_assert` |
| `_Alignof` | `alignof` |
| `_Noreturn` | `#attr[noreturn]` |

迁移细节见[不兼容变更与迁移](/project/breaking-changes/)，各关键字的完整规则见[属性与内建](/reference/attributes/)。

## 布局由目标决定

类型宽度按**输出目标**确定，在类型检查之前就定了。所以同一份源码在不同目标上，`sizeof` 的结果可能不同。

仓库内的 Linux 和 macOS 目标是 LP64（`long` 8 字节），`x86-64-windows-llp64` 是 LLP64（`long` 4 字节），`wasm32-none` 是 ILP32（指针 4 字节）。`short`、`int`、`long long` 在各目标一致。完整表格见[数据布局](/reference/types/#数据布局)。

用 `static_assert` 可以把对布局的假设钉在源码里。这个文件断言 `long` 是 8 字节：

```ccx title="layout_lp64.ccx"
module example.layout;

static_assert(sizeof(long) == 8, "LP64: long is 8 bytes");
static_assert(sizeof(void *) == 8);

int main(void) {
    return 0;
}
```

换目标编译，结果如实反映布局差异：

```sh
ccx --target=aarch64-macos-lp64 --emit=exe layout_lp64.ccx -o layout_macos
ccx --target=x86-64-windows-llp64 --emit=exe layout_lp64.ccx -o layout.exe
```

第一条通过。第二条报错：

```text
layout_lp64.ccx:3:1: static assertion failed: LP64: long is 8 bytes
```

普通 `char` 的符号性也由目标决定：三个 Linux 目标中的 `riscv64-linux-lp64`、`aarch64-linux-lp64` 和裸机 `riscv64-none-lp64` 上是无符号，macOS、`x86-64-linux-lp64`、Windows 和 Wasm 上是有符号。同样可以断言：

```ccx
static_assert((char)255 < 0, "plain char is signed on this target");
```

这条在 `aarch64-macos-lp64` 上通过，在 `riscv64-linux-lp64` 上报 `static assertion failed`。要跨目标搬代码时，别依赖普通 `char` 的符号性，显式写 `signed char` 或 `unsigned char`。

## 比 C 更严格的地方

CCX 拒绝一些 C 编译器只警告、甚至默认放过的写法。下面每条都实测过：

| 写法 | 报错 |
| --- | --- |
| `void *p = answer;`（`answer` 是函数） | `incompatible C types` |
| `int *p = false;` | `incompatible C types` |
| `int *p = 1 - 1;`（函数体内） | `incompatible C types` |
| `int *p = &value;`（`value` 是 `const int`） | `discarded const qualifier` |
| `b = a;`（两个数组） | `assignment requires a modifiable lvalue` |
| `struct Point p = {.x = 1};` | `expected C expression: .` |
| `float f = 1.0;` | `unknown C identifier: float` |
| `_Bool b = 1;` | `_Bool was replaced by bool` |

几条容易踩的：

- **函数指针与 `void *` 不能隐式互转**，要显式转换：`void *code = (void *)answer;`。
- **`false` 不是空指针常量**。空指针目前写 `0`，而且函数体内只有不经运算的零才算，`1 - 1` 不行。
- **隐式转换不能丢弃 `const`/`volatile`**。
- 非 `void` 函数的控制流不能到达末尾，见[从 C 到 CCX](/guide/first-module/#main-的写法)。

整数之间的隐式转换仍然按 C 的规则截断，`unsigned char byte = 300;` 得到 44，这一点没有变严。转换的完整规则见[类型转换](/reference/types/#类型转换)。

## 不支持的特性

当前不在语言范围内：

- 浮点类型 `float`、`double`、`long double`。
- 变参函数、变长数组、位字段。
- `_Generic`、`_Atomic`、`_Alignas`、`_Thread_local`。
- `inline`、`restrict`、`register`、`auto` 说明符，以及 K&R 风格的函数定义。

其中浮点、位字段、`alignas` 和 `thread_local` 在[路线图](/project/roadmap/)里列为计划中的能力缺口。

## 下一步

- [结构体与方法](/guide/structs-and-methods/)：给结构体加方法，理解接收者与 `const`。
- [堆内存与借用](/guide/heap/)：运行时确定长度的数据，以及所有权的表达。
