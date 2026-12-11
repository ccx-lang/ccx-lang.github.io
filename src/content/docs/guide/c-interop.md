---
title: 和 C 代码协作
description: 用 `extern "C"` 调用 C 编译器生成的对象，或把 CCX 函数提供给 C 调用。
sidebar:
  label: 7. 和 C 代码协作
sources:
  - LANGUAGE.md#与-c-对象链接
  - DESIGN.md#平台库导入清单
  - LANGUAGE.md#受管堆与借用
sourceCommit: befacc2
---

CCX 不编译 C 源码，但内置链接器可以直接链接 C 编译器生成的对象。两边靠 `extern "C"` 对接同一个 C 符号名。这也是调用平台库、给程序加上真正输出能力的途径。

## `extern "C"`

在函数或对象的**单条声明**前写 `extern "C"`，把该名称绑定到普通的 C 链接名：

```ccx
extern "C" int increment(int value);
```

- 既可以声明别处定义的 C 函数，也可以声明本模块的 C ABI 定义（带函数体，或带初始化器的对象）。
- 一个名称一旦这样声明，本模块中它的每处声明都要写 `extern "C"`。
- 引号里只能写 `C`，不支持 `extern "C" { ... }` 块写法，也不能与 `static` 同用。
- C ABI 定义是私有定义检查的根，即使不导出也不会报未引用。
- `main` 不能用 `extern "C"` 声明，程序入口由构建清单的 `entry` 选择。

## 链接 C 编译器生成的对象

三步：C 编译器生成对象，`ccx` 生成对象，再把两个对象链接成程序。

```c title="bridge.c"
int increment(int value) {
    return value + 1;
}
```

```ccx title="app.ccx"
module example.app;

extern "C" int increment(int value);

int main(void) {
    return increment(41);
}
```

```sh
clang -target arm64-apple-macos11.0 -c bridge.c -o bridge.o
ccx --target=aarch64-macos-lp64 --emit=obj app.ccx -o app.o
ccx --target=aarch64-macos-lp64 --emit=exe app.o bridge.o -o app
./app; echo $?    # 42
```

**`-target` 里的系统版本不能省。**CCX 的 macOS 产物最低系统版本是 macOS 11.0，用 clang 默认版本编译出的对象会被链接器拒绝：

```text
bridge.o: Mach-O object layout or deployment version is incompatible with target: aarch64-macos-lp64
```

为 Intel macOS 链接时，clang 改用 `-target x86_64-apple-macos11.0`，`ccx` 改用 `--target=x86-64-macos-lp64`。Linux 目标用对应的交叉编译器或 `-target` 三元组，产物是 ELF，不需要导入清单。

用构建清单时，把 C 对象所在的实现模块用 `link` 纳入，见[多模块项目与构建清单](/guide/build-manifest/#纳入没被导入的模块)。

## 调用平台库：给程序加上输出

语言本身没有输出接口，但平台库有。macOS 目标的默认导入清单 `libsystem.imports` 已经包含 `write`、`memcpy`、`realloc` 等 54 个符号，直接声明就能用：

```ccx title="output.ccx"
module example.output;

extern "C" long write(int fd, const void *buffer, unsigned long count);

int main(void) {
    const char text[6] = {"hello"};
    long written = write(1, text, 5);
    return written == 5 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe output.ccx -o output
./output    # 输出 hello
```

签名要按目标布局写：LP64 上 `ssize_t` 是 `long`、`size_t` 是 `unsigned long`。文件描述符 1 是标准输出。

这是本指南里唯一真正打印文字的例子。其余示例用退出状态和 `#test` 表达结果，因为那样不依赖平台库，跨目标一致。

### 默认清单之外的函数

`puts` 不在默认清单里，直接声明会报未定义符号：

```text
greet.ccx: undefined Mach-O symbol: puts
```

补一份导入清单，库仍然是 `libSystem`：

```text title="extra.imports"
imports 1;
macho "/usr/lib/libSystem.B.dylib";
symbol puts;
```

```ccx title="greet.ccx"
module example.greet;

extern "C" int puts(const char *text);

int main(void) {
    return puts("hello from libSystem") >= 0 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe --import-library=extra.imports greet.ccx -o greet
./greet    # 输出 hello from libSystem
```

- 单文件编译和对象链接用 `--import-library=FILE`，可重复；`ccx build` 用清单指令 `import-library 路径`。
- 导入清单只在生成可执行文件时使用，与 `--emit=obj` 同用会报错。对象里的外部符号可以留到最终链接再解析。
- **macOS 只能链接一个动态库**，添加的清单也必须指向 `/usr/lib/libSystem.B.dylib`。Windows 可以导入多个 DLL。
- Linux、裸机和 WebAssembly 不使用导入清单。

格式与各平台默认清单见[平台库导入清单](/targets/import-libraries/)。

## 把定义提供给外部

`extern "C"` 定义无论是否导出都是**全局 C 符号**，C 代码可以直接调用。想让 CCX 的导入方也能通过别名访问同一个绑定，写 `export extern "C"`：

```ccx title="shared_impl.ccx"
module example.impl;

extern "C" int increment(int value) {
    return value + 1;
}

export extern "C" int counter_start = 5;
```

```ccx title="shared_main.ccx"
module example.main;
import example.impl as impl;

extern "C" int increment(int value);

int main(void) {
    return increment(impl::counter_start) == 6 ? 0 : 1;
}
```

```sh
ccx build shared.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o shared
./shared; echo $?    # 0
```

`shared_main.ccx` 自己用 `extern "C"` 声明 `increment`，而 `counter_start` 通过 `impl::` 访问——两处指向的都是同一个 C 名称。

**方法的符号名不要依赖。**方法符号由编译器生成，以 `__ccx_m_` 开头。要从 C 调用方法，写一个 `extern "C"` 包装函数。

## 受管类型不进 C ABI

`heap`、`weak heap`、`span` 和受管结构体只用于 CCX 模块接口，不能出现在 `extern "C"` 签名里。下面每条都实测过：

| 写法 | 报错 |
| --- | --- |
| `extern "C"` 函数带 `span` 形参 | `span parameter is not part of the C ABI` |
| `extern "C"` 函数返回 `heap T` | `heap return requires an ordinary CCX function` |
| `extern "C"` 函数返回受管结构体 | `managed return is not part of the C ABI` |
| 声明 `__ccx_heap_` 开头的保留符号 | `reserved heap runtime symbol: __ccx_heap_data` |
| `extern "C"` 与 `static` 同用 | `conflicting storage classes` |

两条边界值得记住：

- **函数体内用受管类型不影响它的 C ABI**。`extern "C"` 定义可以在体内分配和借用堆数据，只要签名是普通 C 类型。
- `__ccx_heap_resize` 是唯一的例外：它是分配器接口，由清单选中的分配器模块用 `extern "C"` 定义，见[堆内存与借用](/guide/heap/#构建需要运行时模块)。

## 符号约定

- 普通模块名称按模块编码，不同模块的同名私有定义互不冲突。没有 `export` 的是局部符号，导出的是全局符号。
- `extern "C"` 绑定沿用平台的 C 符号约定：**Mach-O 在 C 名称前加下划线，ELF 和 COFF 直接用 C 名称**。所以同一个 `increment` 在 macOS 对象里是 `_increment`，在 Linux 对象里是 `increment`。
- C ABI 对象不能命名为 `_start`，生成 Linux 可执行文件时 C ABI 函数也不能——该符号保留给启动代码。

跨对象调用时，符号名、类型布局和调用约定都要匹配。布局按目标确定，见[类型与声明](/guide/types/#布局由目标决定)。

## 下一步

- [面向不同目标](/guide/targets/)：各平台的产物格式与运行方式。
- [测试](/guide/testing/)：给桥接代码写测试。
- [C 链接](/reference/c-linkage/)：本章规则的完整定义。
