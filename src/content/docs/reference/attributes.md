---
title: 属性与内建
description: 函数属性 #attr[noreturn]，以及 bool、true、false、static_assert、alignof、offsetof 和 unreachable 等内建关键字。
sources:
  - LANGUAGE.md#函数与结构体方法
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#表达式与语句
  - LANGUAGE_PLAN.md#函数属性的位置
  - changes/noreturn-attribute.md
  - changes/retire-noreturn-specifier.md
  - changes/c23-boolean.md
  - changes/retire-bool-spelling.md
  - changes/c23-static-assert.md
  - changes/c23-alignof.md
  - changes/offsetof.md
  - changes/unreachable.md
  - src/c.ccx
  - src/parse.ccx
  - LANGUAGE_PLAN.md#当前优先项受管堆和借用
  - LANGUAGE.md#受管堆与借用
sourceCommit: befacc2
---

本页规定 CCX 的函数属性 `#attr[...]`，以及采用 C23 拼写、无需头文件的内建关键字：`bool`、`true`、`false`、`static_assert`、`alignof`、`offsetof` 和 `unreachable`。

## 关键字一览

以下拼写是保留关键字，不能用作标识符，否则报错 `keyword cannot be used as an identifier`。已有同名标识符需要改名。

| 关键字 | 用途 | 取代的旧拼写 |
| --- | --- | --- |
| `bool`、`true`、`false` | [布尔类型与常量](#布尔类型与常量) | `_Bool` |
| `static_assert` | [静态断言](#static_assert) | `_Static_assert` |
| `alignof` | [对齐查询](#alignof) | `_Alignof` |
| `offsetof` | [成员偏移查询](#offsetof) | `__builtin_offsetof` |
| `unreachable` | [不可达标记](#unreachable) | |

`foreach` 也是保留关键字，用于[遍历语句](/reference/statements/#foreach)。

函数属性 `#attr[noreturn]` 取代 `_Noreturn` 说明符。旧拼写出现时报错，并给出新写法，例如 `_Bool was replaced by bool` 和 `_Noreturn was replaced by #attr[noreturn]`。迁移方式见[不兼容变更与迁移](/project/breaking-changes/)。

## 函数属性

```text
function-attributes = "#" "attr" "[" [ function-attribute { "," function-attribute } [ "," ] ] "]" ;
function-attribute  = "noreturn" ;
```

- `#attr[...]` 是 CCX 的函数声明前缀，只能写在文件作用域中完整的函数声明或定义之前。它可以与声明写在同一行，也可以独占一行。
- 导出函数的属性写在 `export` 之前。写在 `export` 之后报错 `#attr must precede export`。
- 用于对象、`typedef`、结构体、`impl` 块或静态断言时报错 `#attr requires a function declaration`。方法不能加属性。
- 属性列表可以为空。非空列表以逗号分隔，允许一个结尾逗号。
- 重复属性报错 `duplicate function attribute`，未知属性报错 `unknown function attribute`。
- 参数列表、声明符内部、表达式和语句中不能写属性。C23 的 `[[...]]` 属性写法是语法错误。

目前唯一的属性是 `noreturn`：

- 带 `noreturn` 的函数在可达路径上执行 `return` 时报错 `noreturn function cannot return`，到达函数体末尾时报错 `control reaches end of noreturn function`。
- 属性写在函数的任一声明上即对该函数生效，包括之后的定义。属性写在已有定义之后的声明上时，同样检查该定义。
- `noreturn` 不接收参数，写成 `noreturn(...)` 报错 `noreturn attribute takes no arguments`。
- 调用 `noreturn` 函数之后的位置不可达。非 `void` 函数在这类调用之后不需要 `return`。
- 外部的 C 函数也可以声明为 `noreturn`，例如 `#attr[noreturn] extern "C" void exit(int status);`。编译器信任这一声明。

```ccx
module example.noreturn;

#attr[noreturn]
static void stop(void) {
    for (;;) {
    }
}

static int pick(int x) {
    if (x > 0)
        return x;
    stop();
}

int main(void) {
    return pick(1) - 1;
}
```

把 `stop` 的函数体改为空，编译报错 `control reaches end of noreturn function`。

`#attr[deprecated]` 等其他属性尚未支持（计划中，见[路线图](/project/roadmap/)）。

## 布尔类型与常量

- `bool` 是布尔类型，占一个字节，保存 0 或 1。
- `true` 和 `false` 是 `bool` 类型的常量，分别表示 1 和 0。它们可以用于整型常量表达式。
- 与其他整型操作数一起运算时，布尔值适用通常的整型提升，例如 `true + 1` 等于 2。
- 整数或指针转换为 `bool` 时，零得到 `false`，非零值得到 `true`。堆句柄转换为 `bool` 的规则见[空句柄与条件测试](/reference/heap/#空句柄与条件测试)。
- 布尔值不能隐式或显式转换为指针，否则报错。`false` 不是空指针常量，空指针目前写 `0`。

```ccx
module example.boolean;

static_assert(sizeof(true) == 1, "true has type bool");
static_assert(true + 1 == 2);
static_assert((bool)256 == true);

int main(void) {
    bool ready = 256;
    bool done = false;
    int sum = ready + true;
    return ready == 1 && !done && sum == 2 ? 0 : 1;
}
```

CCX 当前不引入 `nullptr` 和 `nullptr_t`。受管堆句柄自身表示空值，通过布尔测试和弱引用提升检查状态，见[受管堆与借用](/reference/heap/#空句柄与条件测试)。

## `static_assert`

`static_assert(条件);` 或 `static_assert(条件, "消息");` 在文件作用域、代码块或聚合定义中检查编译期约束。条件是整型常量表达式，为零时报错 `static assertion failed`，诊断使用断言的源码位置，并显示提供的消息。完整规则见[静态断言](/reference/declarations/#静态断言)。

## `alignof`

- `alignof(type)` 返回目标布局规定的对齐字节数，结果类型与 `sizeof` 相同。
- 操作数须是括号中的完整对象类型名。写表达式、省略括号，或使用 `void`、函数类型和不完整类型，都会报错。
- `alignof` 可以参与整型常量表达式。

## `offsetof`

- `offsetof(type, member)` 返回完整结构体或联合体中数据成员的字节偏移，结果类型与 `sizeof` 相同。
- 成员路径可以包含嵌套字段和常量数组下标，例如 `header.length` 和 `words[2]`。下标须是整型常量表达式，且在数组范围内，否则报错 `offsetof array index is out of bounds`。
- 成员须是数据成员。指定方法时报错 `offsetof requires a data member of a complete structure`。
- `offsetof` 无需头文件，可以参与整型常量表达式。

```ccx
module example.layout;

struct Header {
    unsigned char kind;
    unsigned int length;
};

struct Packet {
    struct Header header;
    unsigned short words[4];
    union {
        int number;
        char text[8];
    } payload;
};

static_assert(alignof(struct Packet) == 4, "packets align to int");
static_assert(offsetof(struct Packet, header.length) == 4);
static_assert(offsetof(struct Packet, words[2]) == 12);
static_assert(offsetof(struct Packet, payload.text[3]) == 19);
static_assert(sizeof(struct Packet) == 24);

enum { WORDS_END = offsetof(struct Packet, words) + sizeof(unsigned short) * 4 };

int main(void) {
    return WORDS_END == 16 ? 0 : 1;
}
```

## `unreachable`

- `unreachable()` 无需头文件，不接收参数，表达式类型为 `void`。写参数时报错 `unreachable() takes no arguments`。
- 执行到 `unreachable()` 时，程序在所有目标上触发陷阱，当前控制流在此终止。
- `unreachable()` 之后的位置不可达，因此非 `void` 函数在它之后不需要 `return`。
- `unreachable()` 不是整型常量表达式。

```ccx
module example.trap;

static int sign(int x) {
    if (x > 0)
        return 1;
    if (x < 0)
        return -1;
    if (x == 0)
        return 0;
    unreachable();
}

int main(void) {
    return sign(-5) + sign(7) + sign(0);
}
```

在 Apple Silicon macOS 上，执行到 `unreachable()` 的进程因 `SIGTRAP` 结束。
