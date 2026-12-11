---
title: 语句
description: 代码块、表达式语句、选择语句、循环语句与 foreach、跳转语句、标号和语句嵌套上限。
sources:
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - DESIGN.md#受管堆运行时
  - tests/language/heap_language.ccx
  - tests/language/managed_heap_macos.sh
  - src/c.ccx
sourceCommit: befacc2
---

本页规定函数体内的语句：代码块、空语句和表达式语句，`if`、`switch`、`for`、`foreach`、`while`、`do`，`break`、`continue`、`return`、`goto` 与标号，以及语句嵌套的上限。

## 语法

```text
compound-statement = "{" { block-item } "}" ;
block-item         = declaration | static-assertion | statement ;
statement          = compound-statement | [ expression ] ";"
                   | "if" "(" expression ")" statement [ "else" statement ]
                   | "while" "(" expression ")" statement
                   | "do" statement "while" "(" expression ")" ";"
                   | "for" "(" for-init [ expression ] ";" [ expression ] ")" statement
                   | "foreach" "(" [ identifier "," ] identifier "in" expression ")" statement
                   | "switch" "(" expression ")" statement
                   | ( identifier | "case" constant-expression | "default" ) ":" statement
                   | "return" [ expression ] ";" | "goto" identifier ";"
                   | ( "break" | "continue" ) ";" ;
for-init           = declaration | [ expression ] ";" ;
static-assertion   = "static_assert" "(" constant-expression
                     [ "," string-literal { string-literal } ] ")" ";" ;
```

在测试根模块中，`assert(表达式);` 也是语句，见[测试声明](/reference/tests/#断言)。

## 代码块

- 代码块中声明、静态断言和语句可以交替出现。
- 代码块中的声明作用域到块结束。内层代码块可以声明与外层同名的名称。
- 声明的规则见[声明与初始化](/reference/declarations/)，静态断言见[静态断言](/reference/declarations/#静态断言)。
- 离开代码块时，块中的受管对象按声明逆序清理，见[生命周期与清理](/reference/heap/#生命周期与清理)。

## 表达式语句与空语句

- 表达式语句求值表达式并丢弃结果。
- 表达式语句不能丢弃受管值。单独调用返回 `heap T` 的函数报错 `managed owner cannot be discarded`。
- 受管类型的赋值须是独立的表达式语句，见[拥有型引用与观察引用](/reference/heap/#拥有型引用与观察引用)。
- 只有分号的语句是空语句。

## 选择语句

- `if` 的条件可以是整数、指针或堆句柄。整数和指针非零为真，堆句柄的真假见[空句柄与条件测试](/reference/heap/#空句柄与条件测试)。`else` 与最近的未配对 `if` 结合。
- `switch` 的控制表达式须为整数，否则报错 `switch requires an integer expression`。控制表达式先做整型提升。
- `case` 标号需要整型常量表达式，值按控制表达式提升后的类型比较。同一 `switch` 中的 `case` 值不能重复，`default` 至多一个。
- 匹配的 `case` 或 `default` 之后的语句按源码顺序执行，未退出时贯穿到后续标号。没有匹配且没有 `default` 时跳过整个语句体。
- `case` 和 `default` 只能出现在 `switch` 中。
- `case` 和 `default` 标号不能跳过同一 `switch` 中受管对象的声明，否则报错 `switch label skips managed initialization`。

## 循环语句

- `while` 在每次迭代前检查条件，`do` 在每次迭代后检查条件。
- `for` 的首项可以是表达式或局部变量声明，包括堆分配声明。声明的变量作用域限于该循环，首项不能声明 `static` 对象。
- `for` 的条件可以省略，省略时视为真。
- 循环条件与 `if` 相同，可以是整数、指针或堆句柄。
- 遍历 `span` 和堆所有者的元素可以用 [`foreach`](#foreach)。

## `foreach`

```text
foreach-statement = "foreach" "(" [ identifier "," ] identifier "in" expression ")" statement ;
```

- `foreach (item in range) 语句` 从前向后遍历 `range` 的元素。`foreach (i, item in range) 语句` 同时绑定从零开始的下标 `i`。
- `foreach` 是保留关键字。`in` 不是关键字，只在循环头中连接绑定和范围表达式。绑定名不能是关键字，两个绑定名不能相同，否则报错 `duplicate local declaration`。

### 范围

- 范围表达式的类型须是 `span T` 或 `heap T`。普通数组、`weak heap T` 和其他类型报错 `foreach requires a span or a strong heap owner`。普通数组可以先绑定到 `span` 局部变量，或写成 `span_sub(array, 0, n)`。
- 范围的来源规则与 [`span` 借用](/reference/heap/#span-借用)相同。拥有型返回值等不稳定的来源报错 `span requires a stable array or heap owner`，先存入局部变量。
- 范围表达式在进入循环时求值一次，循环在开始前取得元素地址和个数。长度为零的视图和空句柄跳过循环体。

### 元素与下标

- `item` 借用当前元素，类型是元素类型，作用域限于本轮。
- 元素可修改时，写入 `item` 会更新原存储。元素类型带 `const` 时，写入报错 `assignment requires a modifiable lvalue`。
- 对 `item` 取地址报错 `cannot take the address of a managed object or element`。
- 下标 `i` 的类型是 `unsigned long long`，只读。赋值报错 `assignment requires a modifiable lvalue`，取地址报错 `address-of requires an lvalue`。
- 被遍历的局部变量可以用本轮的下标直接访问。在 `foreach (i, item in items)` 中，`items[i]` 与 `item` 共用已经验证的元素地址。`items[i + 1]`、`other[i]` 等访问沿用各自的下标检查。

### 借用与清理

- 迭代期间源对象保持借用，必须保持存活。循环体中替换或返回被遍历的堆所有者报错 `heap owner is borrowed by foreach`。
- 每轮结束、`continue`、`break`、`return` 和跳出循环的 `goto` 都清理本轮循环体拥有的局部受管对象。元素本身仍由原所有者管理，不会被释放。
- `goto` 或 `case`、`default` 标号跳入 `foreach` 循环体时报错，分别为 `goto skips managed initialization` 和 `switch label skips managed initialization`。
- `break` 和 `continue` 作用于 `foreach` 的方式与其他循环相同。

只遍历普通数组上的视图时可以单文件编译：

```ccx
module example.foreach_span;

static int sum(span const int values) {
    int total = 0;
    foreach (value in values)
        total += value;
    return total;
}

int main(void) {
    int data[4] = {1, 2, 3, 4};
    span int view = data;
    foreach (i, item in view)
        item += (int)i;
    unsigned start = 1;
    int part = 0;
    foreach (item in span_sub(view, start++, 2))
        part += item;
    if (data[1] != 3 || data[3] != 7 || start != 2 || part != 8)
        return 1;
    return sum(data) == 16 ? 0 : 2;
}
```

第一个循环把下标加到元素上，`data` 变为 `{1, 3, 5, 7}`。第二个循环的范围 `span_sub(view, start++, 2)` 只求值一次，`start` 最终为 2。

遍历堆所有者需要运行时模块，构建方法见[受管堆与借用](/reference/heap/#构建与运行时)：

```ccx
module example.foreach_heap;

int main(void) {
    heap int items[3] = {1, 2, 3};
    weak heap int observer;
    int total = 0;
    foreach (i, item in items) {
        heap int scratch[1] = {item * 2};
        observer = scratch;
        if (i == 0)
            continue;
        total += scratch[0] + items[i];
        if (i == 1)
            break;
    }
    if (observer || !items)
        return 1;
    return total == 6 ? 0 : 2;
}
```

`continue` 和 `break` 离开本轮时都释放 `scratch`，循环结束后 `observer` 失效，`items` 仍然有效。

## 跳转语句

- `break` 退出最近的循环或 `switch`。在循环和 `switch` 之外报错 `break outside a loop or switch`。
- `continue` 转到最近的循环的下一次迭代，跳过其间的 `switch`。在循环之外报错 `continue outside a loop`。
- `return` 结束函数。非 `void` 函数的 `return` 须带表达式，表达式按[隐式转换](/reference/types/#隐式转换)转换为返回类型。`void` 函数的 `return` 不带表达式。[`#attr[noreturn]`](/reference/attributes/#函数属性) 函数中可达的 `return` 报错。
- `goto 标号;` 跳转到同一函数中的标号，可以向前或向后跳。跳入受管对象的作用域并跳过其声明时报错 `goto skips managed initialization`。
- `break`、`continue`、`return` 和离开作用域的 `goto` 先清理途经作用域中的受管对象，见[生命周期与清理](/reference/heap/#生命周期与清理)。

## 标号

- 标号写作 `标识符:`，后面必须跟一条语句，不能直接跟声明或右花括号。
- 标号的作用域是整个函数。同一函数中的标号不能重复，`goto` 引用的标号须有定义，否则报错 `undefined C label`。

```ccx
module example.statements;

static int classify(int n) {
    int score = 0;
    switch (n) {
    case 0:
        score += 1;
    case 1:
        score += 2;
        break;
    default:
        score = -1;
    }
    return score;
}

int main(void) {
    int total = 0;
    for (int i = 0; i < 10; i++) {
        if (i % 2)
            continue;
        if (i > 6)
            break;
        total += i;
    }
    int n = 3;
    do {
        n--;
    } while (n > 0);
    while (n < 2)
        n++;
    if (total != 12 || n != 2)
        goto fail;
    return classify(0) == 3 && classify(1) == 2 && classify(7) == -1 ? 0 : 1;
fail:
    return 2;
}
```

`classify(0)` 从 `case 0` 贯穿到 `case 1`，结果为 3。

## 嵌套深度上限

- 函数体内语句的嵌套深度以 256 为上限，超出时报错 `statement nesting limit reached`。
- 函数体最外层的花括号不计入。代码块、选择、循环、带标号的语句以及其中的语句各计一层。
- 单个函数的 IR 规模另有容量上限，例如基本块不超过 256 个，超出时报错 `too many basic blocks`。

表达式的嵌套上限见[表达式](/reference/expressions/#嵌套深度上限)。
