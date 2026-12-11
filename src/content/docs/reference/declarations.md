---
title: 声明与初始化
description: 对象与类型别名的声明形式、存储与链接、初始化、静态初始值、整型常量表达式和静态断言。
sources:
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - src/c.ccx
sourceCommit: befacc2
---

本页规定对象、类型别名和函数的声明形式，文件作用域与块作用域的存储和链接，初始化规则，静态存储对象的初始值，整型常量表达式和静态断言。类型本身见[类型](/reference/types/)，函数定义见[函数与结构体方法](/reference/functions/)。

## 声明形式

变量、类型别名和函数声明沿用 C 的声明方式：

```text
object-declaration = type-specifiers init-declarator
                     { "," init-declarator } ";" ;
init-declarator    = declarator [ "=" initializer ] ;
initializer        = assignment-expression
                   | "{" initializer { "," initializer } [ "," ] "}" ;
function-signature = return-type identifier "(" [ parameter-list ] ")" ;
parameter-list     = "void" | parameter { "," parameter } ;
parameter          = type-specifiers [ declarator ] ;
```

- 一条对象声明可以包含多个声明符，例如 `int a = 1, *p = &a, arr[2] = {0};`。
- 堆分配、`heap` 与 `weak heap` 句柄和 `span` 视图另有声明语法，局部声明只有一个名字，例如 `heap int data[n];` 和 `span const int view = data;`，见[受管堆与借用](/reference/heap/#语法)。
- 一条函数声明只声明一个函数。
- 同一作用域中重复声明局部名称报错 `duplicate local declaration`。内层代码块可以声明与外层同名的局部名称。

## 存储与链接

| 位置 | 可用写法 |
| --- | --- |
| 文件作用域 | `export`、`static`、`extern`、`extern "C"`、`typedef` |
| 块作用域 | 自动对象、`static` 对象、`typedef` |

- 一条声明至多使用 `static`、`extern` 和 `typedef` 中的一个，否则报错 `conflicting storage classes`。
- 文件作用域中没有 `export` 的定义都是私有定义。`export` 的含义见[模块与名称](/reference/modules/#导出)，`extern "C"` 见 [C 链接](/reference/c-linkage/)。
- 文件作用域的 `extern` 声明对象而不定义它。不带 `extern` 的对象声明是定义，没有初始化器时零初始化。
- 同一对象可以在文件作用域多次声明，类型须相同，否则报错 `incompatible C global declaration`。至多一处带初始化器，否则报错 `duplicate C global initializer`。
- 块作用域可以声明自动对象和 `static` 对象，不能写 `extern`。`for` 的首项不能声明 `static` 对象。
- 声明为对象时，受管句柄、`span` 和受管结构体只能是自动局部对象。文件作用域和 `static` 的受管对象报错，见[首版限制](/reference/heap/#首版限制)。
- 局部自动对象的初始化随声明执行。`static` 对象只初始化一次，跨调用保留值。

```ccx
module example.storage;

static int next_id(void) {
    static int counter;
    return ++counter;
}

int total;
extern int total;

int main(void) {
    typedef int count_type;
    count_type a = 1, *p = &a;
    next_id();
    next_id();
    total = next_id();
    return total == 3 && *p == 1 ? 0 : 1;
}
```

## 初始化

- 标量用表达式初始化，表达式外可以再加一层花括号，例如 `int x = {3};`。
- 聚合用花括号列表初始化，按字段或元素的顺序书写。不支持指定成员或下标的初始化器。
- 给嵌套聚合的各级分别写花括号。数组字段不加花括号时报错 `array initializer requires braces`。
- 列表省略的字段和元素零初始化。初始化项多于数组元素时报错 `too many array initializers`。
- 联合体的列表初始化针对第一个字段。
- `{0}` 将任意聚合初始化为零。
- 局部的结构体对象也可以用同类型的表达式初始化，例如 `struct Point b = a;`。受管结构体用表达式初始化时，只接受同类型的拥有型返回值。
- 未写初始化器的局部受管结构体，受管字段为空，见[受管结构体](/reference/heap/#受管结构体)。
- 堆分配的花括号初始化见[花括号初始化](/reference/heap/#花括号初始化)。
- 未写长度的数组从初始化列表推导长度。空列表 `{}` 不能推导长度，报错 `empty initializer cannot determine array size`。

```ccx
module example.initializers;

struct Point {
    int x, y;
};

struct Line {
    struct Point from, to;
    int weight;
};

union Value {
    int number;
    char bytes[4];
};

int main(void) {
    struct Line line = {{1, 2}, {3, 4}};
    struct Line zero = {0};
    struct Point copy = line.to;
    int grid[2][3] = {{1, 2, 3}, {4}};
    union Value value = {65};
    int squares[] = {0, 1, 4, 9};
    if (line.weight != 0 || zero.to.y != 0 || copy.x != 3)
        return 1;
    if (grid[1][0] != 4 || grid[1][2] != 0 || value.number != 65)
        return 2;
    return sizeof squares == 16 ? 0 : 3;
}
```

## 字符数组的字符串初始化

- `char`、`signed char` 和 `unsigned char` 数组可以用字符串字面量初始化，字面量外可以再加一层花括号。
- 字面量的字节依次填入数组，其后的元素为零。
- 字面量恰好填满数组时省略末尾零字节。超出数组长度时报错 `string initializer exceeds array bound`。
- 未写长度的数组取字面量长度加一。
- 结构体字段和多维数组的元素也可以这样初始化。
- 局部数组的字符串初始化用有界的字节循环复制长字面量并清零尾部，生成的 IR 操作数不随数组长度和字面量长度增长。

```ccx
module example.strings;

struct Entry {
    char name[8];
    int id;
};

int main(void) {
    char name[8] = "ccx";
    char exact[3] = "abc";
    char fitted[] = "four";
    unsigned char braced[4] = {"ok"};
    struct Entry entry = {"main", 1};
    char table[2][4] = {"ab", "cd"};
    if (sizeof name != 8 || name[3] != 0 || exact[2] != 'c')
        return 1;
    if (sizeof fitted != 5 || braced[2] != 0 || entry.name[3] != 'n')
        return 2;
    return table[1][1] == 'd' ? 0 : 3;
}
```

## 静态存储对象的初始值

文件作用域对象和块作用域的 `static` 对象在编译期完成初始化。初始值可以是：

- 整型常量表达式，包括布尔常量。
- 空指针。
- 函数地址，例如 `square`。
- 静态对象的地址，例如 `&counter`、`&table[4]` 或数组名 `table`。
- 字符串字面量，作为指针的初始值时取其首字节的地址。
- 静态对象地址依次加减整型常量，例如 `&table[4] - 1 + 2`。

此外：

- 静态存储对象的结构体和数组初始值须写花括号，不能用另一个对象初始化。
- 局部自动对象的地址不能作为静态初始值，否则报错 `static pointer initializer requires a symbol with static storage`。
- 静态存储对象不能是受管类型。
- 单个对象的初始值最大 2 MiB。

```ccx
module example.static_init;

static int table[8];
static int *const middle = &table[4] - 1 + 2;
static const char *greeting = "hi";

static int square(int x) {
    return x * x;
}

static int (*op)(int) = square;
static int *nothing = 0;

int main(void) {
    static int *first = table;
    if (middle != &table[5] || first != &table[0] || greeting[1] != 'i')
        return 1;
    return op(3) == 9 && nothing == 0 ? 0 : 2;
}
```

## 整型常量表达式

数组长度、带花括号初值的堆分配长度、`case` 标号、枚举值、静态断言条件、静态存储对象的初始值和 `offsetof` 的数组下标使用整型常量表达式。

- 操作数可以是整数常量、布尔常量、字符常量、枚举常量，以及 `sizeof`、`alignof` 和 `offsetof` 查询。
- 可用的运算有括号、一元 `+`、`-`、`~`、`!`、类型转换，二元算术、移位、比较和位运算，以及 `&&`、`||` 和 `?:`。优先级与普通表达式相同。
- 类型转换的目标须是整数、`bool` 或枚举类型，否则报错 `integer constant expression can only cast to an integer type`。转为 `bool` 时，零得到 `false`，非零值得到 `true`。转为其他整数类型时，结果按目标布局截断到目标宽度，再按目标类型的符号性扩展。普通 `char` 的符号性由输出目标决定，枚举类型按 `int` 处理。
- `&&` 和 `||` 的结果为 `int` 类型的 0 或 1。`?:` 的第二和第三操作数按常用算术转换取得共同类型，结果取条件所选分支的值。
- 被求值的运算出现除以零、有符号溢出或无效移位时报错。左移使有符号值溢出也属于无效移位，例如 `1 << 31`。
- `&&` 和 `||` 短路跳过的右操作数，以及 `?:` 未选中的分支，仍须是整型常量表达式，但不求值，因此 `0 && 1 / 0` 和 `1 ? 2 : 1 / 0` 合法。这些操作数中嵌套的数组长度等独立常量表达式仍照常求值。
- 常量表达式中的括号、一元运算、类型转换和 `?:` 的分支合计最多嵌套 64 层。
- 常量表达式中不能使用函数调用、赋值、逗号运算符和 `unreachable()`。

```ccx
module example.constants;

enum Flags {
    FLAG_READ = 1 << 0,
    FLAG_WRITE = 1 << 1,
    FLAG_ALL = FLAG_READ | FLAG_WRITE,
};

static_assert((unsigned char)300 == 44);
static_assert((bool)FLAG_WRITE == true);
static_assert((0 && 1 / 0) == 0 && (1 ? 2 : 1 / 0) == 2);

static int buffer[FLAG_ALL * 4];

int main(void) {
    switch (FLAG_WRITE) {
    case FLAG_READ:
        return 1;
    case FLAG_ALL - FLAG_READ:
        return sizeof buffer == 48 ? 0 : 2;
    }
    return 3;
}
```

## 静态断言

```text
static-assertion = "static_assert" "(" constant-expression
                   [ "," string-literal { string-literal } ] ")" ";" ;
```

- 静态断言可以写在文件作用域、代码块和聚合定义中。
- 条件为零时报错 `static assertion failed`。诊断使用断言的源码位置，并显示提供的消息。消息可以省略。
- 消息须是字符串字面量，相邻的字面量会拼接。
- 静态断言不能导出。
- `static_assert` 是保留关键字。旧拼写 `_Static_assert` 报错，迁移时改用 `static_assert`。

```ccx
module example.assertions;

struct Header {
    unsigned char kind;
    unsigned int length;
    static_assert(sizeof(unsigned int) == 4, "length is 32 bits");
};

static_assert(sizeof(struct Header) == 8);

int main(void) {
    static_assert(alignof(struct Header) == 4, "header " "alignment");
    return 0;
}
```

把文件作用域的条件改为 `sizeof(struct Header) == 4`，编译报错 `static assertion failed`。
