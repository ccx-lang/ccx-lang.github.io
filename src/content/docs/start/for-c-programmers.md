---
title: 给 C 程序员
description: 按主题对照 CCX 与 C 的相同和不同之处，并链接到语言参考。
sources:
  - LANGUAGE.md
  - LANGUAGE_PLAN.md
  - CHANGELOG.md
  - changes/build-retire-c-input.md
  - changes/c23-alignof.md
  - changes/c23-boolean.md
  - changes/c23-static-assert.md
  - changes/noreturn-attribute.md
  - changes/offsetof.md
  - changes/retire-bool-spelling.md
  - changes/retire-noreturn-specifier.md
  - changes/unreachable.md
  - changes/managed-heap-runtime.md
  - LANGUAGE.md#受管堆与借用
  - LANGUAGE_PLAN.md#当前优先项受管堆和借用
  - MEMORY_PRIMITIVES_DESIGN.md
sourceCommit: befacc2
---

CCX 保留 C 的外形：声明、类型、表达式和语句的写法与 C 相同。不同之处在于代码的组织方式、几个改用 C23 拼写的关键字、受管堆与借用，以及若干在 C 中只是警告或未定义、在 CCX 中直接报错的规则。本页按主题对照，每行链接到语言参考中的完整规则。

## 一个例子

下面两个模块分别对应 C 中的“头文件加实现文件”和“使用方”。`stack.ccx` 用 `export` 公开结构体，用 `impl` 块定义方法。`main.ccx` 用 `import` 取代 `#include`，通过别名 `stack` 访问导出的类型。

```ccx title="stack.ccx"
module example.stack;

export struct Stack {
    int items[8];
    int count;
};

static_assert(sizeof(struct Stack) == 36);

impl Stack {
    bool push(int value) {
        if (self->count == 8)
            return false;
        self->items[self->count++] = value;
        return true;
    }

    int top(void) const {
        return self->items[self->count - 1];
    }
}
```

```ccx title="main.ccx"
module example.main;
import example.stack as stack;

#attr[noreturn]
static void halt(void) {
    for (;;) {
    }
}

int main(void) {
    struct stack::Stack s = {0};
    if (!s.push(41) || !s.push(42))
        halt();
    return s.top() == 42 ? 0 : 1;
}
```

```text title="app.build"
module example.stack stack.ccx
module example.main main.ccx
entry example.main
```

清单和构建命令见[构建清单](/tools/build-manifest/)。

## 相同之处

| 主题 | 说明 | 参考 |
| --- | --- | --- |
| 声明语法 | 声明符、指针、数组、函数指针 `int (*f)(int)` 的写法与 C 相同 | [声明与初始化](/reference/declarations/) |
| 整数类型 | `char`、`short`、`int`、`long`、`long long` 及其有符号、无符号写法，宽度按目标的 LP64、LLP64 或 ILP32 布局确定 | [类型](/reference/types/#数据布局) |
| 普通 `char` 的符号性 | 由目标决定，与该平台 C ABI 一致 | [类型](/reference/types/#数据布局) |
| 结构体与联合体 | 字段按目标布局排列，可以整体复制、按值传参和返回 | [类型](/reference/types/#结构体与联合体) |
| 运算符 | 优先级、结合性、整型提升和常用算术转换与 C 相同 | [表达式](/reference/expressions/) |
| 语句 | `if`、`switch`、`for`、`while`、`do`、`goto` 与 C 相同，`switch` 未退出时贯穿 | [语句](/reference/statements/) |
| 空指针 | 写 `0`。CCX 当前不引入 `nullptr`，受管堆句柄自身表示空值 | [类型](/reference/types/#隐式转换) |
| 零参数函数 | `f()` 和 `f(void)` 都表示没有参数，调用按原型检查 | [函数与结构体方法](/reference/functions/#函数原型与定义) |
| `main` | `int main(void)` 或 `int main(int argc, char **argv)`，执行到末尾返回 0 | [函数与结构体方法](/reference/functions/#程序入口) |

## 不同之处

| 主题 | C | CCX | 参考 |
| --- | --- | --- | --- |
| 代码组织 | `#include` 头文件 | 每个文件是一个模块，用 `import 模块名 as 别名;` 导入，写 `别名::名称` 访问 | [模块与名称](/reference/modules/) |
| 预处理 | `#define`、`#if` 等 | 没有预处理器。常量用枚举，目标差异用 `#config` 选择导入 | [源文件与词法](/reference/lexical/#指令)、[目标配置](/reference/config/) |
| 默认可见性 | 文件作用域名称默认外部链接，`static` 表示内部链接 | 默认私有，`export` 公开给导入方 | [模块与名称](/reference/modules/#导出) |
| 未使用的私有定义 | 至多是警告 | 私有函数、方法和对象须从构建根可达，否则报错 | [模块与名称](/reference/modules/#私有定义的引用检查) |
| 不透明类型 | 头文件只放前置声明 | 导出前置声明得到不透明类型，导出定义或 `typedef` 时公开布局 | [模块与名称](/reference/modules/#结构体布局的公开) |
| 结构体方法 | 没有 | `impl` 块定义方法，`self` 是接收者，`obj.f()` 和 `ptr->f()` 静态调用 | [函数与结构体方法](/reference/functions/#impl-块) |
| 堆内存 | `malloc` 和 `free` 手动管理 | `heap T data[n];` 分配零初始化的元素，最后一份拥有型引用释放时自动清理。`weak heap T` 观察对象而不延长寿命。裸指针和手动管理仍然保留 | [受管堆与借用](/reference/heap/) |
| 数组视图 | 指针加长度两个参数 | `span T` 借用数组或堆数据，`span_size` 取长度，`span_sub` 取子视图，下标受检查，越界时陷入 | [受管堆与借用](/reference/heap/#span-借用) |
| 遍历元素 | `for` 循环加下标 | `foreach (item in items)` 或 `foreach (i, item in items)` 遍历 `span` 和堆所有者 | [语句](/reference/statements/#foreach) |
| 布尔类型 | `_Bool`，或 `<stdbool.h>` 的 `bool` | `bool`、`true`、`false` 是关键字，`true` 和 `false` 的类型是 `bool` | [属性与内建](/reference/attributes/#布尔类型与常量) |
| 静态断言 | `_Static_assert` | `static_assert`，消息可以省略 | [声明与初始化](/reference/declarations/#静态断言) |
| 对齐查询 | `_Alignof` | `alignof` | [属性与内建](/reference/attributes/#alignof) |
| 成员偏移 | `<stddef.h>` 的 `offsetof` 宏 | 内建的 `offsetof`，无需头文件 | [属性与内建](/reference/attributes/#offsetof) |
| 不可达标记 | C23 `<stddef.h>` 的 `unreachable()`，到达时行为未定义 | 内建的 `unreachable()`，到达时在所有目标上触发陷阱 | [属性与内建](/reference/attributes/#unreachable) |
| 不返回的函数 | `_Noreturn` 或 `[[noreturn]]` | 声明前写 `#attr[noreturn]`，编译器检查函数不会返回 | [属性与内建](/reference/attributes/#函数属性) |
| 非 `void` 函数的末尾 | 执行到末尾后使用返回值是未定义行为 | 控制流能到达末尾即报错，`main` 除外 | [函数与结构体方法](/reference/functions/#函数原型与定义) |
| C 代码 | 同一编译器编译 | CCX 不编译 C 源码。C 编译器生成对象，CCX 用 `extern "C"` 声明并链接 | [C 链接](/reference/c-linkage/) |
| `extern "C"` | C++ 写法，可以用块 | 每条声明单独写 `extern "C"`，不支持块写法 | [C 链接](/reference/c-linkage/#extern-c) |
| 整数转指针 | 隐式转换通常只给警告 | 只有零常量能隐式转换为指针，其他整数须显式转换，布尔值不能转换为指针 | [类型](/reference/types/#隐式转换) |
| 丢弃 `const` | 通常只给警告 | 报错 `discarded const qualifier` | [类型](/reference/types/#限定符) |
| 函数指针与 `void *` | 常见编译器允许隐式转换 | 只能显式转换 | [类型](/reference/types/#隐式转换) |
| 常量表达式溢出 | 有符号溢出是未定义行为 | 整型常量表达式中的除零、有符号溢出和无效移位报错 | [声明与初始化](/reference/declarations/#整型常量表达式) |
| 警告 | 编译器给出各类警告 | 编译器不输出警告，只有错误 | [记法说明](/reference/notation/#规则的措辞) |

## 退役的拼写

以下拼写在 CCX 中报错，并在诊断中给出新写法。已有同名标识符需要改名。

| 退役拼写 | 改用 |
| --- | --- |
| `_Bool` | `bool` |
| `_Static_assert` | `static_assert` |
| `_Alignof` | `alignof` |
| `_Noreturn` | `#attr[noreturn]` |
| `__builtin_offsetof` | `offsetof` |

`bool`、`true`、`false`、`static_assert`、`alignof`、`offsetof`、`unreachable` 和 `foreach` 是保留关键字。C 代码中以这些名称命名的变量和函数需要改名，见[源文件与词法](/reference/lexical/#关键字)。`heap`、`weak`、`span` 和 `in` 不是关键字，仍可以作普通标识符。

## 不支持的 C 特性

以下 C 特性不在当前语言范围内，见[类型](/reference/types/#不支持的类型特性)：

- 浮点类型、变参函数、变长数组和位字段。
- 指定成员或下标的初始化器，例如 `.x = 1` 和 `[2] = 3`。
- `_Generic`、`_Atomic`、`_Alignas` 和 `_Thread_local`。
- `inline`、`restrict`、`register` 和 `auto` 说明符，以及 K&R 风格的函数定义。
- 字符串和字符字面量的编码前缀，例如 `L"..."` 和 `u8"..."`。
- 函数定义中省略参数名。

## 计划中的变化

语言演进计划继续向 C23 对齐并收紧编译期检查。以下内容尚未实现（计划中，见[路线图](/project/roadmap/)）：

- `constexpr`、`typeof`、空初始化 `= {}`、二进制字面量、数字分隔符和指定底层类型的枚举。
- 用 `0o755` 取代前导 0 的八进制，用 `\x` 取代八进制转义。
- `switch` 隐式贯穿、丢弃函数返回值、未使用的局部变量和参数、非布尔条件和有损的整数隐式转换报错。
- 受管堆投入使用后，按剩余裸指针的实际用法确定指针转换规则。
