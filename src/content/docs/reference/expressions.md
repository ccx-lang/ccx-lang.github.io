---
title: 表达式
description: 运算符优先级与结合性、各类运算的操作数与结果、左值与右值、受管句柄与视图、复合字面量和嵌套深度上限。
sources:
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#所有权与观察引用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - src/c.ccx
sourceCommit: befacc2
---

本页规定运算符的优先级与结合性，各类运算接受的操作数和结果类型，左值与右值，复合字面量，以及解析器对表达式嵌套深度的限制。整型常量表达式的额外规则见[声明与初始化](/reference/declarations/#整型常量表达式)。

## 优先级与结合性

运算符优先级从高到低如下。前缀、条件和赋值按右结合，其余同级二元运算符按左结合。优先级决定表达式如何分组，实参求值顺序仍沿用 C 的规则。

| 层级 | 运算符或写法 |
| --- | --- |
| 后缀 | 调用 `()`、下标 `[]`、成员 `.` 和 `->`、后缀 `++` 和 `--` |
| 一元与转换 | 前缀 `++`、`--`、`+`、`-`、`!`、`~`、取地址 `&`、解引用 `*`、`(type)`、`sizeof`、`alignof` |
| 乘除余 | `*`、`/`、`%` |
| 加减 | `+`、`-` |
| 移位 | `<<`、`>>` |
| 关系 | `<`、`<=`、`>`、`>=` |
| 相等 | `==`、`!=` |
| 位与、异或、或 | `&`、`^`、`\|`，三者依次降低 |
| 逻辑与、或 | `&&`、`\|\|`，两者依次降低 |
| 条件 | `? :` |
| 赋值 | `=`、`+=`、`-=`、`*=`、`/=`、`%=`、`<<=`、`>>=`、`&=`、`^=`、`\|=` |
| 逗号 | `,` |

## 基本表达式

- 标识符、`别名::名称` 形式的限定名、整数、字符和字符串字面量、`true` 和 `false`，以及括号表达式。
- `typedef` 名称不是表达式，否则报错 `typedef name is not an expression`。未声明的名称报错 `unknown C identifier`。
- 函数名不调用时得到函数地址，可以赋给函数指针。
- `offsetof(type, member)` 和 `unreachable()` 是内建表达式，见[属性与内建](/reference/attributes/)。
- `span_size(x)` 和 `span_sub(s, start, count)` 是内建名称，见[受管堆与借用](/reference/heap/#span_size-与-span_sub)。

## 算术与位运算

- 一元 `+`、`-` 和 `~` 要求整数操作数，结果为提升后的类型。
- 二元算术和位运算要求整数操作数，先做[算术转换](/reference/types/#算术转换)。
- 整型常量表达式中的除零、有符号溢出和无效移位报错，见[整型常量表达式](/reference/declarations/#整型常量表达式)。
- 移位的结果类型是提升后的左操作数类型。

## 指针运算

- 指针加减整数按元素大小移动，整数可以写在 `+` 的任一侧。
- 指向兼容元素类型的两个指针可以相减，结果是元素间距，类型为有符号的指针宽度整数：LP64 和 `wasm32-none` 上为 `long`，LLP64 上为 `long long`。元素类型不同时报错 `pointer subtraction requires compatible element types`。
- `p[i]` 等价于 `*(p + i)`。
- 两个指针相加、指针与整数相乘等其他组合报错。

## 比较

- 整数比较先做算术转换，结果为 `int` 类型的 0 或 1。
- 两个指针可以做相等比较，所指类型去掉限定符后须相同，或一个是 `void *`、另一个是对象指针。函数指针不能与 `void *` 比较，否则报错 `incompatible pointer operands`。
- 关系比较 `<`、`<=`、`>` 和 `>=` 要求两个指针指向相同的对象类型，`void *` 和函数指针不能做关系比较。
- 指针可以与空指针常量做相等比较。

## 逻辑运算与条件运算

- `!` 的操作数可以是整数、指针或堆句柄。对整数和指针，`!x` 等于 `x == 0`，结果为 `int`。
- `&&` 和 `||` 只在需要时求值右操作数，结果为 `int` 类型的 0 或 1。
- `?:` 只求值所选的分支。第二和第三操作数可以是两个整数（取共同类型）、两个 `void`、同一结构体类型、两个兼容的指针，或一个指针与空指针常量。其他组合报错 `unsupported conditional operands`。

```ccx
module example.operators;

static int calls;

static int *next_slot(int *slots) {
    calls++;
    return slots;
}

int main(void) {
    int slots[4] = {1, 2, 3, 4};
    int *first = &slots[0];
    int *last = &slots[3];
    int value = 1 + 2 * 3 << 1;
    *next_slot(slots) += 10;
    if (value != 14 || calls != 1 || slots[0] != 11)
        return 1;
    if (last - first != 3 || *(first + 2) != 3 || 2[slots] != 3)
        return 2;
    if ((0 && slots[9]) || !(1 || slots[9]))
        return 3;
    return (5 & 3 | 8) == 9 ? 0 : 4;
}
```

## 赋值

- 赋值需要可修改的左值。`const` 对象、含 `const` 字段的结构体、数组和右值不能赋值，否则报错 `assignment requires a modifiable lvalue`。
- 右操作数按[隐式转换](/reference/types/#隐式转换)转换为左操作数的类型。
- 复合赋值 `x op= y` 只求值一次左操作数。
- 结构体可以整体赋值，两侧须是同一结构体类型。
- `++` 和 `--` 要求可修改的整数或指针对象。

## 左值与结构体右值

- 变量、解引用 `*p`、下标 `a[i]`、成员访问 `s.f` 和 `p->f` 的结果，以及复合字面量，是左值。
- 取地址 `&` 要求左值或函数，否则报错 `address-of requires an lvalue`。受管对象和堆元素不能取地址。
- 函数返回的结构体，以及结构体类型的 `?:`、赋值和逗号表达式的结果，都是右值。
- 可以读取结构体右值的成员，读取的是结构体副本，但不能给其成员赋值或取其地址。
- 在结构体右值上调用方法时，方法作用于临时副本，见[函数与结构体方法](/reference/functions/#方法调用)。

## 受管句柄与视图

- `data[i]` 和 `view[i]` 访问堆元素和视图元素，结果是左值。每次访问检查句柄和下标，越界时陷入，见[访问检查与陷入](/reference/heap/#访问检查与陷入)。
- 堆句柄可以作 `!`、`&&` 和 `||` 的操作数，以及 `?:` 的第一个操作数，真假见[空句柄与条件测试](/reference/heap/#空句柄与条件测试)。`span` 不能这样使用，报错 `span has no scalar value`。
- 堆句柄不能参与算术、比较和指针运算，也不能与整数或指针相互转换。
- 对句柄、受管结构体、堆元素和 `foreach` 元素取地址报错 `cannot take the address of a managed object or element`。
- 受管类型的赋值须是独立的表达式语句，`?:` 不能选择受管对象，见[拥有型引用与观察引用](/reference/heap/#拥有型引用与观察引用)。
- 受管对象不能作逗号运算符的操作数。作左操作数报错 `managed owner cannot be discarded`，作右操作数报错 `managed object cannot be used in a comma expression`。

## 复合字面量

函数体内可以用 `(type){initializer-list}` 创建复合字面量：

- 它是一个按初始化列表初始化的自动对象，初始化规则与同类型的局部对象相同。
- 它是可修改的左值，可以取地址、赋值和调用方法。
- 静态存储对象的初始值中不能使用复合字面量。

```ccx
module example.compound;

struct Point {
    int x, y;
};

static int sum(struct Point p) {
    return p.x + p.y;
}

int main(void) {
    int total = sum((struct Point){3, 4});
    int *values = (int[3]){1, 2, 3};
    struct Point *origin = &(struct Point){0};
    origin->x = 5;
    return total == 7 && values[2] == 3 && origin->x == 5 ? 0 : 1;
}
```

## `sizeof` 与 `alignof`

- `sizeof(type)` 返回类型的字节数，`sizeof expression` 返回表达式类型的字节数。表达式操作数只用于查询类型，不求值。
- `alignof(type)` 返回类型的对齐字节数，只接受括号中的完整对象类型名。
- 结果类型见[数据布局](/reference/types/#数据布局)。`void`、函数类型和不完整类型没有布局，查询时报错。

```ccx
module example.unevaluated;

static int calls;

static int touch(void) {
    calls++;
    return 1;
}

int main(void) {
    int n = 0;
    unsigned long a = sizeof touch();
    unsigned long b = sizeof n++;
    return a == 4 && b == 4 && calls == 0 && n == 0 ? 0 : 1;
}
```

## 嵌套深度上限

解析器限制递归嵌套的深度，超出上限时报告所在的文件、行和列。

- 单个完整表达式（含初始化器）的嵌套深度上限为 256，超出时报错 `expression nesting limit reached`。
- 进入下列语法成分时深度各加一：赋值表达式（包括每个实参，以及括号和下标中的表达式），一元表达式（包括一元运算符、类型转换和 `sizeof` 的操作数），`?:` 的第三个操作数，优先级更高的二元运算右操作数，以及每层初始化花括号。
- 例如，`return` 语句中的括号或函数调用最多嵌套 127 层，连续的一元运算符最多 254 个。
- 整型常量表达式中的括号、一元运算、类型转换和 `?:` 的分支另以 64 层为上限。
- 语句的嵌套上限见[语句](/reference/statements/#嵌套深度上限)。
