---
title: C 链接
description: extern "C" 与 export extern "C" 的语言规则，受管类型与 C ABI 的边界，以及模块名称和 C 名称的符号约定。
sources:
  - LANGUAGE.md#与-c-对象链接
  - LANGUAGE.md#裸机构建
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - DESIGN.md#受管堆运行时
  - src/c.ccx
sourceCommit: befacc2
---

本页规定模块与 C 对象链接时的语言规则：`extern "C"` 绑定、`export extern "C"`、受管类型与 C ABI 的边界，以及模块名称和 C 名称在目标文件中的符号约定。用 C 编译器生成对象并与 CCX 产物链接的步骤见[和 C 代码协作](/guide/c-interop/)。

## `extern "C"`

- 在函数或对象的单条声明前写 `extern "C"`，把该名称绑定到普通的 C 链接名称。
- `extern "C"` 可以声明在别处定义的 C 函数或对象，也可以声明模块内的 C ABI 定义，即带函数体的函数或带初始化器的对象。
- 一个名称一旦用 `extern "C"` 声明，本模块中它的每一处声明都须写 `extern "C"`，否则报错 `C ABI declaration must spell extern "C"`。
- 引号中只能写 `C`，否则报错 `unsupported module linkage language`。不支持 `extern "C" { ... }` 块写法。
- `extern "C"` 不能与 `static` 同用。
- C ABI 定义是[私有定义检查](/reference/modules/#私有定义的引用检查)的根，即使不导出也不会报未引用。
- `main` 不能用 `extern "C"` 声明，程序入口由构建清单选择。
- C ABI 对象不能命名为 `_start`，该符号保留给可执行文件的启动代码。生成 Linux 可执行文件时，C ABI 函数也不能命名为 `_start`。

```ccx
module example.bridge;

extern "C" int increment(int value);

export int next(int value) {
    return increment(value);
}
```

`increment` 可以由同一清单中的另一个模块用 `extern "C"` 定义，也可以由目标平台的 C 编译器生成的实现对象提供。跨对象调用的符号、类型布局及调用约定须匹配。

## `export extern "C"`

`export extern "C"` 同时让导入模块通过别名访问该绑定。导入方写 `别名::名称`，链接时使用的仍是 C 名称。

```ccx title="impl.ccx"
module example.impl;

extern "C" int increment(int value) {
    return value + 1;
}

export extern "C" int counter_start = 5;
```

```ccx title="main.ccx"
module example.main;
import example.impl as impl;

extern "C" int increment(int value);

int main(void) {
    return increment(impl::counter_start) == 6 ? 0 : 1;
}
```

```text title="app.build"
module example.impl impl.ccx
module example.main main.ccx
entry example.main
```

`main.ccx` 没有导入 `increment` 的声明，而是自己用 `extern "C"` 声明它。两处声明指向同一个 C 名称。

## 受管类型

受管类型只用于 CCX 模块接口，不进入 C ABI 签名：

| `extern "C"` 声明中的写法 | 诊断 |
| --- | --- |
| `span` 形参 | `span parameter is not part of the C ABI` |
| `heap T` 或 `weak heap T` 返回类型 | `heap return requires an ordinary CCX function` |
| 受管结构体返回类型 | `managed return is not part of the C ABI` |
| 句柄或受管结构体形参 | `managed owners cannot be parameters` |

- 带 `span` 形参或受管返回值的函数按普通 CCX 函数声明，导入方通过模块接口直接调用，见[函数接口](/reference/heap/#函数接口)。
- 以 `__ccx_heap_` 开头的 C 名称保留给堆运行时模块 `runtime.heap_abi`，其中包括编译器生成的调用入口。其他模块用 `extern "C"` 声明或定义这类名称时报错，例如 `reserved heap runtime symbol: __ccx_heap_data`。
- `__ccx_heap_resize` 例外。它是分配器接口，由构建清单选择的分配器模块用 `extern "C"` 定义，见[构建与运行时](/reference/heap/#构建与运行时)。
- 这项保留只针对 C 名称。普通模块名称按模块编码，不受影响。
- 函数体内使用受管类型不影响该函数的 C ABI。`extern "C"` 定义可以在函数体中分配和借用堆数据。

## 符号名

- 普通模块名称按模块编码。不同模块中的同名私有定义互不冲突。
- 模块中有链接的名称在编码后有长度上限，超出时报错 `qualified module symbol exceeds length limit`。缩短模块名或名称即可。
- 普通模块名称中，没有 `export` 的定义在目标文件中是局部符号，导出定义是全局符号。
- C ABI 定义无论是否导出，都是全局符号。
- `extern "C"` 绑定沿用输出平台的 C 符号约定：Mach-O 目标在 C 名称前加下划线，ELF 和 COFF 目标直接使用 C 名称。
- 入口模块的 `main` 按平台的 C 符号约定命名，ELF 上是 `main`，Mach-O 上是 `_main`。
- 方法的符号由编译器生成，以 `__ccx_m_` 开头。C 代码不应依赖方法的符号名，需要从 C 调用时用 `extern "C"` 包装函数。
- 使用受管堆的程序引用以 `__ccx_heap_` 开头的运行时 C 符号，由 `runtime.heap_abi` 定义。

以 `example.bridge` 为例，为 `x86-64-linux-lp64` 生成的对象中，`next` 是编码后的全局符号，`increment` 是未定义的 C 符号 `increment`。为 `aarch64-macos-lp64` 生成时，C 符号是 `_increment`。

## 其他平台约定

- 裸机启动代码可以声明 `extern "C" char __bss_start, __bss_end, __stack_top;`，取各符号的地址作为边界，见[裸机](/targets/bare-metal/)。
- 平台库提供的 C 符号通过库导入清单解析，见[平台库导入](/targets/import-libraries/)。
