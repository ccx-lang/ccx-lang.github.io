---
title: 不兼容变更与迁移
description: 从 v0.1.0 到当前开发版的不兼容变更，以及每项变更的旧写法、新写法和迁移方法。
sources:
  - LANGUAGE_PLAN.md#推出方式
  - RELEASE.md#版本号
  - CHANGELOG.md
  - changes/
  - LANGUAGE.md
  - MEMORY_PRIMITIVES_DESIGN.md
sourceCommit: befacc2
---

本页记录已发布版本与开发版之间的不兼容变更。每项给出改了什么、旧写法、新写法、迁移方法和对应的 PR。全部变更见[更新记录](/project/changelog/)。

## 0.x 阶段的兼容策略

1.0 之前不承诺兼容。0.x 期间每个 MINOR 版本都可以加入不兼容的规则。有不兼容变更或新增功能时递增 MINOR，只有修复时递增 PATCH。

以下变化视为不兼容：

- 已接受的源码被拒绝或含义改变。
- 命令行选项、输出路径约定或退出状态改变。
- 目标描述语法、构建清单格式、对象文件、模块缓存或 C ABI 数据布局改变。
- `ccx test` 的选项、结果分类或报告格式改变。

只影响诊断措辞或性能的变化不计入。

新写法分两步落地，两步可以在同一个 MINOR 版本内完成：

1. 编译器开始接受新写法，旧写法仍照常接受。
2. 编译器和运行时源码迁移到新写法，最后让旧写法报错。

旧写法的报错信息给出改法。更新记录用“不兼容”类型记录会使旧代码编译失败的改动。

## v0.1.0 到开发版

开发版指 ccx 仓库 `main` 分支的当前状态，版本号为 `0.2.0-dev`。

| 变更 | 旧写法 | 新写法 | PR |
| --- | --- | --- | --- |
| [退役 C 源码输入](#退役-c-源码输入) | `.c` 输入、`--input=c`、清单的 `source` | 模块源码，或用 C 编译器生成对象后链接 | [#26](https://github.com/ccx-lang/ccx/pull/26) |
| [`bool`、`true`、`false` 成为关键字](#booltruefalse-成为关键字) | 用作标识符；布尔值转换为指针 | 改名；空指针写整数零 | [#28](https://github.com/ccx-lang/ccx/pull/28) |
| [`_Static_assert` 改为 `static_assert`](#_static_assert-改为-static_assert) | `_Static_assert(c, "m");` | `static_assert(c, "m");` 或 `static_assert(c);` | [#29](https://github.com/ccx-lang/ccx/pull/29) |
| [`_Alignof` 改为 `alignof`](#_alignof-改为-alignof) | `_Alignof(type)` | `alignof(type)` | [#30](https://github.com/ccx-lang/ccx/pull/30) |
| [`_Noreturn` 改为 `#attr[noreturn]`](#_noreturn-改为-attrnoreturn) | `_Noreturn` 函数说明符 | 声明前的 `#attr[noreturn]` | [#34](https://github.com/ccx-lang/ccx/pull/34) |
| [`_Bool` 改为 `bool`](#_bool-改为-bool) | `_Bool` | `bool` | [#37](https://github.com/ccx-lang/ccx/pull/37) |
| [`__builtin_offsetof` 改为 `offsetof`](#__builtin_offsetof-改为-offsetof) | `__builtin_offsetof(type, member)` | `offsetof(type, member)` | [#38](https://github.com/ccx-lang/ccx/pull/38) |
| [`unreachable` 成为关键字](#unreachable-成为关键字) | 用作标识符 | 改名 | [#39](https://github.com/ccx-lang/ccx/pull/39) |
| [`foreach` 成为关键字](#foreach-成为关键字) | 用作标识符 | 改名 | [#41](https://github.com/ccx-lang/ccx/pull/41) |

下文的单文件示例都用 `ccx --target=aarch64-macos-lp64 --emit=exe 文件名 -o 程序` 在 macOS ARM64 上编译运行，诊断与目标无关。除布尔值转换为指针的两个示例外，各项旧写法都能被 v0.1.0 编译，在开发版中报出所列的诊断，编译失败时退出状态为 1。

下面的命令可以找出源码中已退役的拼写。`bool`、`true`、`false`、`static_assert`、`alignof`、`offsetof`、`unreachable` 和 `foreach` 用作标识符时，编译器会逐处报错。

```sh
grep -rnE '_Bool|_Noreturn|_Static_assert|_Alignof|__builtin_offsetof' --include='*.ccx' .
```

### 退役 C 源码输入

**改了什么**：`ccx` 不再编译 C 源码。移除了 `--input=c`、按 `.c` 扩展名推断的 C 输入和构建清单的 `source` 指令，同时移除只服务于普通 C 翻译单元的前端规则，例如结构体内声明方法时必须显式写出 `self` 参数，以及私有定义检查对 C 单元的例外。`--input=obj`、`extern "C"` 和外部对象链接保留。

**旧写法**：直接编译 `.c` 文件，或在清单中用 `source` 登记 C 文件。

```sh
ccx --emit=exe hello.c -o hello
ccx --input=c --emit=exe hello.c -o hello
```

```text title="hello.build"
source hello.c
output hello
```

前两条命令都报：

```text
ccx: C sources are not compiled by ccx; compile them with a C compiler and link the object: hello.c
```

用 `ccx build hello.build` 构建清单时报：

```text
hello.build:1:1: manifest source was removed; compile C sources with a C compiler and link the objects: hello.c
```

**新写法**：把源码改写为模块，或保留 C 源码，用 C 编译器生成对象后与 CCX 产物链接。

改写为模块时，在文件开头加上 `module 名称;`，扩展名改为 `.ccx`。只导入目标模块的单个模块文件可以直接交给 `ccx` 编译，不需要清单。

```ccx title="hello.ccx"
module hello;

int main(void) {
    return 0;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe hello.ccx -o hello
```

清单中的 `source hello.c` 改为 `module hello hello.ccx`，并用 `entry hello` 选择提供 `main` 的模块。清单的其他写法见[构建清单](/tools/build-manifest/)。

```text title="hello.build"
module hello hello.ccx
entry hello
output hello
```

保留 C 源码时，CCX 一侧用 `extern "C"` 声明 C 函数，两边分别生成对象，再交给 `ccx --input=obj --emit=exe` 链接。

```ccx title="app.ccx"
module app;

extern "C" int increment(int value);

int main(void) {
    return increment(41) == 42 ? 0 : 1;
}
```

```c title="increment.c"
int increment(int value) { return value + 1; }
```

```sh
clang -target arm64-apple-macos11.0 -c increment.c -o increment.o
ccx --target=aarch64-macos-lp64 --emit=obj app.ccx -o app.o
ccx --target=aarch64-macos-lp64 --input=obj --emit=exe app.o increment.o -o app
./app
```

程序以状态 0 退出。

**怎么迁移**：

- 由 CCX 编译的 `.c` 文件改写为模块。结构体内声明的方法可以继续写名为 `self` 的结构体指针参数，也可以省略它。
- 仍需按 C 编译的代码交给 C 编译器，生成的对象与 CCX 对象一起链接。各目标可接受的外部对象见[与 C 互操作](/guide/c-interop/)和[目标与平台](/targets/support/)。
- 已改写为模块但仍使用 `.c` 扩展名的文件，可以加 `--input=module` 按模块编译。

**PR**：[#26](https://github.com/ccx-lang/ccx/pull/26)。单个模块文件直接编译由 [#16](https://github.com/ccx-lang/ccx/pull/16) 加入，v0.1.0 中没有这项功能。

### `bool`、`true`、`false` 成为关键字

**改了什么**：CCX 支持 C23 的 `bool`、`true` 和 `false`。`true` 和 `false` 是 `bool` 类型的常量。这三个拼写成为保留关键字，不能再作标识符。将布尔值隐式或显式转换为指针会报错，空指针仍用整数零表示。

**旧写法**：v0.1.0 接受名为 `bool`、`true` 或 `false` 的标识符。

```ccx title="flags.ccx"
module example.flags;

int main(void) {
    int true = 1;
    return true - 1;
}
```

```text
flags.ccx:4:9: keyword cannot be used as an identifier: true
```

布尔值不能充当空指针，也不能显式转换为指针。v0.1.0 接受把 `_Bool` 变量显式转换为指针。

```ccx title="null.ccx"
module example.null;

int main(void) {
    int *p = false;
    return p == 0 ? 0 : 1;
}
```

```text
null.ccx:4:9: incompatible C types
```

```ccx title="null.ccx"
module example.null;

int main(void) {
    bool flag = false;
    int *p = (int *)flag;
    return p == 0 ? 0 : 1;
}
```

```text
null.ccx:5:14: cannot cast a boolean value to a pointer
```

**新写法**：

```ccx title="flags.ccx"
module example.flags;

int main(void) {
    int truth = 1;
    bool ready = true;
    return ready ? truth - 1 : 1;
}
```

```ccx title="null.ccx"
module example.null;

int main(void) {
    int *p = 0;
    return p == 0 ? 0 : 1;
}
```

**怎么迁移**：给名为 `bool`、`true`、`false` 的变量、参数、成员、函数和枚举常量改名。需要空指针时写整数零。

**PR**：[#28](https://github.com/ccx-lang/ccx/pull/28)

### `_Static_assert` 改为 `static_assert`

**改了什么**：编译期断言改用 C23 的 `static_assert`，消息可以省略。`_Static_assert` 已移除。`static_assert` 成为保留关键字。

**旧写法**：

```ccx title="limits.ccx"
module example.limits;

_Static_assert(sizeof(int) == 4, "int must be 32 bits");

int main(void) {
    return 0;
}
```

```text
limits.ccx:3:1: _Static_assert was replaced by static_assert
```

**新写法**：

```ccx title="limits.ccx"
module example.limits;

static_assert(sizeof(int) == 4, "int must be 32 bits");
static_assert(sizeof(long long) == 8);

int main(void) {
    return 0;
}
```

**怎么迁移**：把 `_Static_assert` 替换为 `static_assert`，参数不变。名为 `static_assert` 的标识符需要改名，否则报 `keyword cannot be used as an identifier: static_assert`。

**PR**：[#29](https://github.com/ccx-lang/ccx/pull/29)

### `_Alignof` 改为 `alignof`

**改了什么**：用 `alignof(type)` 查询目标规定的类型对齐。`_Alignof` 已移除。`alignof` 成为保留关键字。

**旧写法**：

```ccx title="layout.ccx"
module example.layout;

struct Pair {
    char tag;
    long long value;
};

int main(void) {
    return _Alignof(struct Pair) == 8 ? 0 : 1;
}
```

```text
layout.ccx:9:12: _Alignof was replaced by alignof
```

**新写法**：

```ccx title="layout.ccx"
module example.layout;

struct Pair {
    char tag;
    long long value;
};

int main(void) {
    return alignof(struct Pair) == 8 ? 0 : 1;
}
```

**怎么迁移**：把 `_Alignof` 替换为 `alignof`。名为 `alignof` 的标识符需要改名，否则报 `keyword cannot be used as an identifier: alignof`。

**PR**：[#30](https://github.com/ccx-lang/ccx/pull/30)

### `_Noreturn` 改为 `#attr[noreturn]`

**改了什么**：函数属性改用 CCX 的声明前缀 `#attr[...]`。`_Noreturn` 已退役，写在 `extern "C"` 之前或之后都会报错。`#attr[noreturn]` 只能写在完整的函数声明或定义之前。带该属性的函数在可达路径上执行 `return` 或到达函数体末尾时报错，与原来的检查相同。

**旧写法**：

```ccx title="stop.ccx"
module example.stop;

extern "C" _Noreturn void exit(int status);

_Noreturn static void stop(int status) {
    exit(status);
}

int main(void) {
    stop(3);
}
```

```text
stop.ccx:3:12: _Noreturn was replaced by #attr[noreturn]
```

**新写法**：

```ccx title="stop.ccx"
module example.stop;

#attr[noreturn]
extern "C" void exit(int status);

#attr[noreturn]
static void stop(int status) {
    exit(status);
}

int main(void) {
    stop(3);
}
```

程序以状态 3 退出。导出函数的属性写在 `export` 之前：`#attr[noreturn]` 单独一行，下一行写 `export void stop(int status)`。写在 `export` 之后会报 `#attr must precede export`。属性的完整规则见[属性](/reference/attributes/)。

**怎么迁移**：删去 `_Noreturn`，在该函数声明或定义的前一行写 `#attr[noreturn]`。名为 `_Noreturn` 的标识符需要改名，它们同样报 `_Noreturn was replaced by #attr[noreturn]`。

**PR**：[#34](https://github.com/ccx-lang/ccx/pull/34)。`#attr[noreturn]` 由 [#32](https://github.com/ccx-lang/ccx/pull/32) 加入。

### `_Bool` 改为 `bool`

**改了什么**：布尔类型统一使用 `bool`，旧拼写 `_Bool` 会报错。

**旧写法**：

```ccx title="ready.ccx"
module example.ready;

int main(void) {
    _Bool ready = 1;
    return ready ? 0 : 1;
}
```

```text
ready.ccx:4:5: _Bool was replaced by bool
```

**新写法**：

```ccx title="ready.ccx"
module example.ready;

int main(void) {
    bool ready = true;
    return ready ? 0 : 1;
}
```

**怎么迁移**：把 `_Bool` 替换为 `bool`。名为 `_Bool` 的标识符需要改名，它们同样报 `_Bool was replaced by bool`。

**PR**：[#37](https://github.com/ccx-lang/ccx/pull/37)

### `__builtin_offsetof` 改为 `offsetof`

**改了什么**：用 `offsetof(type, member)` 查询成员的字节偏移，无需头文件。`__builtin_offsetof` 已移除。`offsetof` 成为保留关键字。

**旧写法**：

```ccx title="offset.ccx"
module example.offset;

struct Pair {
    char tag;
    long long value;
};

int main(void) {
    return __builtin_offsetof(struct Pair, value) == 8 ? 0 : 1;
}
```

```text
offset.ccx:9:12: __builtin_offsetof was replaced by offsetof
```

**新写法**：

```ccx title="offset.ccx"
module example.offset;

struct Pair {
    char tag;
    long long value;
};

int main(void) {
    return offsetof(struct Pair, value) == 8 ? 0 : 1;
}
```

**怎么迁移**：把 `__builtin_offsetof` 替换为 `offsetof`，参数不变。名为 `offsetof` 的标识符需要改名，否则报 `keyword cannot be used as an identifier: offsetof`。

**PR**：[#38](https://github.com/ccx-lang/ccx/pull/38)

### `unreachable` 成为关键字

**改了什么**：新增无需头文件的 `unreachable()`，执行到时在所有目标上触发陷阱。`unreachable` 成为保留关键字，不能再作标识符。

**旧写法**：

```ccx title="state.ccx"
module example.state;

int main(void) {
    int unreachable = 0;
    return unreachable;
}
```

```text
state.ccx:4:9: keyword cannot be used as an identifier: unreachable
```

**新写法**：给标识符改名。`unreachable()` 可用于标记不会执行到的位置。

```ccx title="state.ccx"
module example.state;

static int sign(int value) {
    if (value > 0)
        return 1;
    if (value < 0)
        return -1;
    if (value == 0)
        return 0;
    unreachable();
}

int main(void) {
    return sign(5) == 1 ? 0 : 1;
}
```

**怎么迁移**：给名为 `unreachable` 的变量、函数和其他标识符改名。

**PR**：[#39](https://github.com/ccx-lang/ccx/pull/39)

### `foreach` 成为关键字

**改了什么**：新增 `foreach` 语句，逐个借用 `span` 或强堆所有者的元素，可以同时绑定下标。`foreach` 成为保留关键字，不能再作标识符。变量、参数、函数、结构体成员、枚举常量、`typedef` 名、标号、导入别名和模块名中的一段都受影响。语句的规则见[受管堆与借用](/reference/heap/)。

`heap`、`weak` 和 `span` 只在后面紧跟元素类型时作为类型前缀，`in` 只在 `foreach` 的循环头中连接绑定和范围。它们没有成为保留字，原有的同名标识符照常使用。

**旧写法**：v0.1.0 接受名为 `foreach` 的标识符。

```ccx title="loop.ccx"
module example.loop;

static int foreach(int count) {
    int total = 0;
    for (int i = 0; i < count; ++i)
        total += i;
    return total;
}

int main(void) {
    return foreach(4) == 6 ? 0 : 1;
}
```

```text
loop.ccx:3:12: keyword cannot be used as an identifier: foreach
```

**新写法**：给标识符改名。`foreach` 可以遍历借用普通数组的 `span`。

```ccx title="loop.ccx"
module example.loop;

static int sum_below(int count) {
    int total = 0;
    for (int i = 0; i < count; ++i)
        total += i;
    return total;
}

int main(void) {
    int values[3] = {1, 2, 3};
    span const int view = values;
    int total = 0;
    foreach (value in view)
        total += value;
    return sum_below(4) == total ? 0 : 1;
}
```

程序以状态 0 退出。

**怎么迁移**：给名为 `foreach` 的标识符改名。名为 `heap`、`weak`、`span` 或 `in` 的标识符不需要改动。

**PR**：[#41](https://github.com/ccx-lang/ccx/pull/41)

### 开发版内部的变化

[更新记录](/project/changelog/)中 #41 还有一条“移除 `shared heap T`”，提交说明中另有“受管堆清单须登记 `runtime.heap_clear`”的不兼容提示。这两项都是 #41 开发过程中的中间状态：`shared heap T` 在同一个 PR 中加入后又由 `heap T` 取代，`runtime.heap_clear` 的要求也在同一个 PR 中加入。v0.1.0 没有受管堆，这两项不影响从 v0.1.0 升级的源码和清单。受管堆程序的清单写法见[构建清单](/tools/build-manifest/)。
