---
title: 源文件与词法
description: 模块源文件、空白与注释、标识符、关键字、字面量和源码指令的规则。
sources:
  - LANGUAGE.md#源文件与词法
  - LANGUAGE.md#单个模块文件
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - src/parse.ccx
  - src/c.ccx
sourceCommit: befacc2
---

本页规定模块源文件如何切分为记号：空白与注释、标识符、关键字、整数、字符和字符串字面量，以及以 `#` 开头的指令。

## 源文件

- 模块源码约定使用扩展名 `.ccx`。每个源文件声明一个模块，见[模块与名称](/reference/modules/)。
- 单个模块可以直接交给 `ccx` 编译。多个模块在[构建清单](/tools/build-manifest/)中登记，再交给 `ccx build`。
- 扩展名不是 `.ccx` 的模块源码可加 `--input=module`。
- 未指定输入模式的 `.c` 文件、`--input=c` 和清单的 `source` 指令都会报错。C 源码由 C 编译器编译，再以对象与 CCX 产物链接，见 [C 链接](/reference/c-linkage/)。

## 空白与注释

- 空格、水平制表、换行、回车、垂直制表和换页是空白。空白分隔记号，本身没有含义。
- `//` 开始行注释，到行尾结束。
- `/*` 开始块注释，到第一个 `*/` 结束。块注释不嵌套。文件结束前没有找到 `*/` 时报错 `unterminated comment`。
- 源码中的 `#` 不开始注释，它引入[指令](#指令)。在构建清单中，行首的 `#` 才表示注释。

```ccx
module example.comments;

/* 块注释不嵌套：/* 这里的开头不起作用 */
int main(void) {
    return 0; // 行注释
}
```

块注释中再写一个 `*/` 会提前结束注释，其后的文字按源码解析并报错。

## 标识符

- 标识符以 ASCII 字母或下划线开头，后续可以包含 ASCII 字母、数字和下划线。
- 标识符区分大小写。
- 除字符串字面量外，单个记号最长 79 字节，超出时报错 `token exceeds length limit`。模块中有链接的名称还受编码后符号长度的限制，见 [C 链接](/reference/c-linkage/#符号名)。
- 以 `__ccx_m_` 开头的名称保留给编译器生成的方法符号，不能用来声明文件作用域的函数或对象。
- 以 `__ccx_heap_` 开头的 C 名称保留给堆运行时，`extern "C"` 声明和定义不能使用，见 [C 链接](/reference/c-linkage/#受管类型)。

## 关键字

CCX 沿用 C 的类型、存储、限定和语句关键字。以下拼写也是关键字，不能用作标识符，写成标识符时报错 `keyword cannot be used as an identifier`：

```text
bool  true  false  static_assert  alignof  offsetof  unreachable  foreach
```

前七个是 C23 拼写，`foreach` 引出[遍历语句](/reference/statements/#foreach)。

以下 C11 拼写已退役，出现时报错并给出新写法。已有同名标识符需要改名。

| 退役拼写 | 改用 |
| --- | --- |
| `_Bool` | `bool` |
| `_Static_assert` | `static_assert` |
| `_Alignof` | `alignof` |
| `_Noreturn` | `#attr[noreturn]` |
| `__builtin_offsetof` | `offsetof` |

C23 关键字的规则见[属性与内建](/reference/attributes/)。CCX 另有 `module`、`import`、`as`、`export` 和 `impl` 等模块写法，见[模块与名称](/reference/modules/)和[函数与结构体方法](/reference/functions/)。在测试根模块中，`assert` 保留给断言语句，见[测试声明](/reference/tests/)。

`heap`、`weak`、`span` 和 `in` 不是关键字，仍可以作普通标识符：

- `heap`、`weak` 和 `span` 只在允许类型说明符的位置、且后面能开始一个元素类型时，才作为受管类型的前缀，见[前缀的识别](/reference/heap/#前缀的识别)。
- `in` 只在 `foreach` 的循环头中连接绑定和范围表达式。
- `span_size` 和 `span_sub` 是内建名称。同名的函数或变量可见时，按普通名字解析。

```ccx
module example.contextual;

struct Range {
    int heap, weak, span, in;
};

static int span(int x) {
    return x + 1;
}

int main(void) {
    int data[2] = {1, 2};
    span int view = data;
    struct Range r = {1, 2, 3, 4};
    int in = r.heap + r.weak + r.span + r.in;
    int total = 0;
    foreach (item in view)
        total += item;
    return in == 10 && total == 3 && span(1) == 2 ? 0 : 1;
}
```

上例中 `span(1)` 调用函数 `span`，`span int view` 声明视图。把字段名改成 `foreach` 时报错 `keyword cannot be used as an identifier: foreach`。

## 整数字面量

- 十进制字面量以非零数字开头，或是单独的 `0`。
- 以 `0` 开头的多位字面量是八进制，只能包含数字 `0` 到 `7`。例如 `017` 等于 15，`08` 报错。
- 以 `0x` 或 `0X` 开头的字面量是十六进制。
- 后缀 `u` 或 `U` 表示无符号，`l` 或 `L` 表示长整型，`ll` 或 `LL` 表示 `long long`。无符号后缀可以写在长度后缀之前或之后，例如 `42U`、`0xffUL`、`1LL` 和 `1llu`。`ll` 须连写且大小写一致，`1lL`、`1LUL` 和重复的 `u` 报错 `unsupported integer suffix`。
- 字面量的类型按 C 的规则取第一个能容纳其值的类型。无后缀的十进制字面量依次尝试 `int`、`long` 和 `long long`。八进制和十六进制字面量还会尝试相应的无符号类型。类型的宽度按输出目标的数据布局确定，见[类型](/reference/types/#数据布局)。
- 超出 `unsigned long long` 范围的字面量报错。无后缀或只带长度后缀的十进制字面量超出 `long long` 范围时也报错。
- 负号是一元运算符，不属于字面量。

二进制字面量和数字分隔符尚未支持（计划中，见[路线图](/project/roadmap/)）。

```ccx
module example.integers;

static_assert(017 == 15 && 0x1F == 31);
static_assert(sizeof(2147483647) == 4);
static_assert(sizeof(2147483648) == 8);
static_assert(sizeof(0xffffffff) == 4 && 0xffffffff > 0);
static_assert(sizeof(1LL) == 8 && sizeof(1u) == 4);

int main(void) {
    return 0;
}
```

## 字符字面量

- 字符字面量写在单引号中，表示一个字节，表达式类型为 `int`。
- 字面量的值按普通 `char` 解释。普通 `char` 为有符号的目标上，`'\xff'` 等于 `-1`；为无符号的目标上等于 `255`。各目标的符号性见[类型](/reference/types/#数据布局)。
- 多字节字符常量和空字符常量报错。
- 不支持 `L`、`u`、`U` 和 `u8` 等前缀。

## 字符串字面量

- 字符串字面量写在双引号中，由各字节和末尾的零字节构成，类型为 `char` 数组，存放在只读数据中。
- 相邻的字符串字面量拼接为一个字面量，只保留最后的零字节。
- 字面量不能跨行。行尾之前没有闭合引号时报错 `unterminated quoted literal`。
- 不支持编码前缀。

字符串可以初始化字符数组，规则见[声明与初始化](/reference/declarations/#字符数组的字符串初始化)。

## 转义序列

字符和字符串字面量支持以下转义序列：

| 写法 | 含义 |
| --- | --- |
| `\a` `\b` `\f` `\n` `\r` `\t` `\v` | 响铃、退格、换页、换行、回车、水平制表、垂直制表 |
| `\\` `\'` `\"` `\?` | 反斜杠、单引号、双引号、问号 |
| `\` 后接一到三位八进制数字 | 按八进制取值的字节，最多读取三位 |
| `\x` 后接十六进制数字 | 读取其后全部十六进制数字，按十六进制取值的字节 |

- 数字转义的值须在一个字节范围内，即不超过 255，否则报错 `escape exceeds byte range`。
- `\x` 后至少要有一位十六进制数字。
- 其他转义序列报错 `unsupported escape sequence`。

八进制转义计划退役，届时改用 `\x` 写法（计划中，见[路线图](/project/roadmap/)）。

```ccx
module example.literals;

import target.layout as layout;

static_assert('\xff' == (layout::CHAR_MIN < 0 ? -1 : 255));
static_assert(sizeof "ab" "c" == 4);

int main(void) {
    char text[] = "ab" "c\x41\101\n";
    int quote = '\'';
    if (sizeof text != 7 || text[3] != 'A' || text[4] != 'A')
        return 1;
    return quote == 39 ? 0 : 2;
}
```

## 指令

`#` 后接名称引入 CCX 的源码指令。每种指令只能出现在规定的位置：

| 指令 | 位置 | 说明 |
| --- | --- | --- |
| `#config[...]` | 导入列表中，独占一行 | [目标配置](/reference/config/) |
| `#attr[...]` | 文件作用域的函数声明或定义之前 | [属性与内建](/reference/attributes/#函数属性) |
| `#test`、`#test[...]` | 测试根模块的文件作用域，独占一行 | [测试声明](/reference/tests/) |
| `#mutate[...]` | `#test` 与测试函数之间，独占一行 | [测试声明](/reference/tests/#ir-变异测试) |

源码不接受 `#include`、`#define`、`#if` 等 C 预处理指令：

- 公共声明通过模块导出和 `import` 共享。
- 整型编译期常量用枚举表达。
- 目标差异用 `#config` 选择导入。

在导入列表中写 C 预处理指令时报错 `unknown module directive, use import for module dependencies`。在其他声明之间写指令时报错 `module directives belong before the declarations in the import list`。

```ccx
module example.directives;

#include "stdio.h"

int main(void) {
    return 0;
}
```

上例在第 3 行报错 `unknown module directive, use import for module dependencies: include`。
