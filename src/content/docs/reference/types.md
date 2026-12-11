---
title: 类型
description: 基础类型、限定符、指针、数组、结构体、联合体、枚举、受管句柄与视图、数据布局和类型转换。
sources:
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#webassembly
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - src/c.ccx
sourceCommit: befacc2
---

本页规定 CCX 的类型：基础类型、限定符、派生类型、受管句柄与视图、按目标确定的数据布局，以及隐式和显式类型转换。声明的写法和初始化见[声明与初始化](/reference/declarations/)。

## 基础类型

| 类型 | 写法 |
| --- | --- |
| 空类型 | `void` |
| 布尔类型 | `bool` |
| 字符类型 | `char`、`signed char`、`unsigned char` |
| 有符号整数 | `short`、`int`、`long`、`long long`，可加 `signed` 或 `int`，例如 `long long int` |
| 无符号整数 | `unsigned short`、`unsigned` 或 `unsigned int`、`unsigned long`、`unsigned long long` |

- 普通 `char`、`signed char` 和 `unsigned char` 是三个不同的类型。普通 `char` 的符号性由目标决定，见[数据布局](#数据布局)。
- `bool` 占一个字节，保存 0 或 1。`true` 和 `false` 是 `bool` 类型的常量，见[属性与内建](/reference/attributes/#布尔类型与常量)。
- 说明符的组合沿用 C 的规则。`long long long`、`short long` 等无效组合报错 `invalid combination of C type specifiers`。

## 限定符

- `const` 和 `volatile` 可用于对象类型及指针的各层，例如 `const int *p`、`int *const p` 和 `const volatile int *p`。
- `const` 对象和含 `const` 字段的结构体不能赋值。
- 隐式转换不能丢弃指针所指类型的限定符，否则报错 `discarded const qualifier` 或 `discarded volatile qualifier`。

## 指针

- 指针声明符沿用 C 的写法，例如 `int *p`、`const int *p` 和 `char **argv`。
- 括号声明符支持单层指针形式：函数指针 `int (*callback)(int)` 和数组指针 `int (*row)[4]`。
- `void *` 可以与任何对象指针相互隐式转换，见[类型转换](#类型转换)。

## 数组

- 数组是定长的，例如 `int table[2][4]`。每一维的长度是正的整型常量表达式。
- 有初始化器时，最外层长度可以省略，由初始化列表的元素个数或字符串字面量的长度推导。内层长度不能省略，否则报错 `inner array dimension must be complete`。
- 数组最多 32 维。静态存储对象最大 32 MiB，局部自动对象最大 64 KiB，超出时报错 `local object exceeds the supported stack object size`。
- 函数参数中的数组类型调整为指向元素的指针。
- 数组不能整体赋值。不支持变长数组。运行时确定长度的元素序列用 `heap T name[n];` 分配，见[受管堆与借用](/reference/heap/#分配)。
- 受管句柄和受管结构体不能组成普通数组，见[首版限制](/reference/heap/#首版限制)。

## 结构体与联合体

- `struct` 和 `union` 支持数据字段、嵌套聚合、整体复制，以及受目标 ABI 支持的按值参数和返回值。`wasm32-none` 尚不支持聚合的按值调用，见 [WebAssembly](/targets/wasm/)。
- 具名的结构体和联合体只能在文件作用域定义。代码块中可以定义匿名结构体。
- 每个结构体和联合体至少要有一个数据字段，否则报错 `structure requires at least one data member`。
- 结构体字段按声明顺序和目标布局排列，每个字段按自身的对齐要求放置，总大小向上取整到最大对齐。联合体的字段共享起始地址，大小取最大字段。
- 结构体可以声明方法，见[函数与结构体方法](/reference/functions/)。方法不参与布局，数据布局、初始化和复制只处理字段。
- 聚合定义中可以写[静态断言](/reference/declarations/#静态断言)。
- 结构体可以包含 `heap T` 和 `weak heap T` 字段，这类结构体不能整体复制，见[受管结构体](/reference/heap/#受管结构体)。联合体不能包含受管字段。
- 不支持位字段。

## 枚举

- `enum` 只能在文件作用域定义，例如 `enum Color { RED, GREEN = 5, BLUE };`。枚举项列表允许结尾逗号。
- 枚举常量的类型是 `int`，值须在 `int` 范围内，否则报错 `enumerator is outside the range of int`。没有显式值的枚举项取前一项加 1，第一项为 0。
- 枚举类型按 `int` 处理，占 4 字节，可以与整数相互隐式转换。
- 导出枚举定义时，tag 和枚举常量一并公开，见[模块与名称](/reference/modules/#导出)。

## 类型别名

- `typedef` 可以写在文件作用域或代码块中，为类型命名，例如 `typedef unsigned long size_type;`。
- 同一作用域中可以重复声明同一类型的 `typedef`。用同一名称表示不同类型，或用 `typedef` 名称声明变量或函数，都会报错。

```ccx
module example.types;

typedef unsigned long size_type;

enum Color { RED, GREEN = 5, BLUE };

struct Point {
    int x, y;
};

static int add(int a, int b) {
    return a + b;
}

static struct Point mirror(struct Point p) {
    struct Point out = {p.y, p.x};
    return out;
}

int main(void) {
    int table[2][4] = {{1, 2, 3, 4}, {5, 6, 7, 8}};
    int (*row)[4] = table;
    int (*callback)(int, int) = add;
    const int *read_only = &table[0][0];
    int digits[] = {1, 2, 3};
    struct Point q = mirror((struct Point){1, 2});
    enum Color color = BLUE;
    volatile size_type count = sizeof digits / sizeof digits[0];
    if (row[1][2] != 7 || callback(2, 3) != 5 || *read_only != 1)
        return 1;
    if (q.x != 2 || q.y != 1 || color != 6 || count != 3)
        return 2;
    return 0;
}
```

## 受管句柄与视图

| 类型 | 说明 |
| --- | --- |
| `heap T` | 拥有型引用，8 字节句柄 |
| `weak heap T` | 观察引用，8 字节句柄 |
| `span T`、`span const T` | 借用一段连续元素，只能作自动局部变量和函数形参 |

- `T` 是元素类型，须是完整的对象类型，可以带限定符，例如 `heap const int`。
- 句柄不是指针，不能做指针运算，也不能与整数或指针相互转换。
- 受管类型不能用 `typedef` 命名。`typedef heap int Owner;` 报错 `heap return requires an ordinary CCX function`，`typedef span int View;` 报错 `span can only be a local or a parameter`。
- 对句柄对象求 `sizeof` 得到 8。`sizeof` 的括号中不能写受管类型名，`sizeof(heap int)` 报错 `unknown C identifier: heap`。

分配、所有权、借用和清理的规则见[受管堆与借用](/reference/heap/)。

## 数据布局

布局计算使用输出目标的数据布局，类型检查之前即已确定。整数字面量的类型、混合整数运算的转换、`sizeof` 和 `alignof` 的结果都按目标宽度确定。

| 类型 | LP64 | LLP64 | `wasm32-none`（ILP32） |
| --- | --- | --- | --- |
| `bool`、`char` | 1 | 1 | 1 |
| `short` | 2 | 2 | 2 |
| `int`、枚举 | 4 | 4 | 4 |
| `long` | 8 | 4 | 4 |
| `long long` | 8 | 8 | 8 |
| 指针 | 8 | 8 | 4 |
| `heap T`、`weak heap T` | 8 | 8 | 8 |

- 仓库内的 Linux 和 macOS 目标使用 LP64。目标描述可用 `layout.long 4;` 将 `long` 设为 32 位，以表达 LLP64，`x86-64-windows-llp64` 即是如此。
- 对齐要求由目标描述给出。表中各目标的标量按自身大小对齐，`wasm32-none` 的 `long long` 也按 8 字节对齐。
- `sizeof` 和 `alignof` 的结果是无符号整数，在 LP64 和 `wasm32-none` 上为 `unsigned long`，在 LLP64 上为 `unsigned long long`。

普通 `char` 的符号性由目标定义：

| 目标 | 普通 `char` |
| --- | --- |
| `riscv64-linux-lp64`、`aarch64-linux-lp64`、`riscv64-none-lp64` | 无符号 |
| `x86-64-linux-lp64`、`aarch64-macos-lp64`、`x86-64-macos-lp64`、`x86-64-windows-llp64`、`wasm32-none` | 有符号 |

可用 `sizeof(type)`、`sizeof expression`、`alignof(type)` 和 `offsetof(type, member)` 检查布局，见[属性与内建](/reference/attributes/)。这些查询可以参与整型常量表达式。

```ccx
module example.sizes;

struct Pair {
    char tag;
    int value;
    long long total;
};

union Word {
    unsigned int whole;
    unsigned char bytes[4];
};

static_assert(sizeof(short) == 2 && sizeof(int) == 4);
static_assert(sizeof(long long) == 8 && sizeof(bool) == 1);
static_assert(sizeof(struct Pair) == 16 && alignof(struct Pair) == 8);
static_assert(offsetof(struct Pair, value) == 4);
static_assert(sizeof(union Word) == 4);

int main(void) {
    return 0;
}
```

## 类型转换

### 隐式转换

赋值、初始化、传参和返回时，值按以下规则隐式转换为目标类型：

- 整数类型之间可以隐式转换。结果按目标布局截断到目标宽度，再按目标类型的符号性扩展。例如 `unsigned char byte = 300;` 得到 44。
- 整数和指针可以转换为 `bool`，零或空指针得到 `false`，其他值得到 `true`。堆句柄也可以转换为 `bool`，见[空句柄与条件测试](/reference/heap/#空句柄与条件测试)。
- 指针之间，所指类型去掉限定符后相同时可以转换，且不能丢弃限定符。
- `void *` 与对象指针可以相互转换。函数指针与 `void *` 之间不能隐式转换。
- 值为零的非布尔整型常量表达式表示空指针，例如 `0`、`0L` 和 `'\0'`。在函数体内，只有不经运算的零才是空指针常量，`1 - 1` 不是。
- 其他整数不能隐式转换为指针。布尔值不能隐式或显式转换为指针，否则报错。
- 结构体只能在同一类型之间复制。受管结构体不能复制，只能接收同类型的拥有型返回值。
- 堆句柄之间的转换见[拥有型引用与观察引用](/reference/heap/#拥有型引用与观察引用)，`span` 的构造见 [`span` 借用](/reference/heap/#span-借用)。
- 其余组合报错 `incompatible C types`。

### 显式转换

`(type)expression` 显式转换：

- 转换为 `void` 时丢弃值。
- 任意两种指针类型之间可以转换，包括函数指针与 `void *`。
- 指针与整数之间可以转换，但 `bool` 不能转换为指针。
- 整数类型之间的转换与隐式转换相同。
- 结构体和联合体的值只能转换为 `void`。转换的目标也不能是结构体、联合体或数组类型。这些情形报错 `unsupported scalar cast`。数组操作数先转换为指向首元素的指针。
- 堆句柄不能显式转换为指针或整数，报错 `unsupported scalar cast`。

### 算术转换

- 整数运算先做整型提升：`bool`、字符类型、`short`、`unsigned short` 和枚举提升为 `int`。
- 二元运算的两个操作数再按 C 的常用算术转换取得共同类型。`long` 与 `unsigned int`、`long long` 与 `unsigned long` 的组合，结果取决于 `long` 的宽度。
- 移位的结果类型是提升后的左操作数类型。

```ccx
module example.conversions;

static int answer(void) {
    return 42;
}

int main(void) {
    int value = 7;
    void *any = &value;
    int *again = any;
    void *code = (void *)answer;
    int (*call)(void) = (int (*)(void))code;
    bool flag = again;
    int *none = 0;
    char narrow = (char)300;
    unsigned char byte = 300;
    if (*again != 7 || call() != 42 || !flag || none != 0)
        return 1;
    return narrow == 44 && byte == 44 ? 0 : 2;
}
```

## 不支持的类型特性

以下特性不在当前语言范围内：

- 浮点类型 `float`、`double` 和 `long double`。
- 变参函数、变长数组、位字段。
- `_Generic`、`_Atomic`、`_Alignas` 和 `_Thread_local`。
- `inline`、`restrict`、`register` 和 `auto` 说明符，以及 K&R 风格的函数定义。

浮点类型、位字段、`alignas` 和 `thread_local` 列在语言演进计划的能力缺口中（计划中，见[路线图](/project/roadmap/)）。
