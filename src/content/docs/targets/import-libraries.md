---
title: 平台库导入清单
description: macOS 和 Windows 程序用导入清单声明平台库符号，用 --import-library 或 import-library 添加清单。
sources:
  - DESIGN.md#平台库导入清单
  - DESIGN.md#windows-x64-coff
  - LANGUAGE.md#模块与名称
  - README.md#构建宿主版与交叉编译
  - targets/libsystem.imports
  - targets/kernel32.imports
  - tests/targets/user32.imports
  - tests/pe.sh
sourceCommit: befacc2
---

导入清单是一个文本文件，声明一个平台动态库及其中可以调用的符号。macOS 和 Windows 程序调用系统函数时，内置链接器按导入清单把符号解析为动态导入。Linux、裸机和 WebAssembly 目标不使用导入清单。

## 格式

```text title="user32.imports"
imports 1;
dll "USER32.dll";
symbol IsWindow;
```

- 第一行 `imports 1;` 是格式版本。
- 第二行声明库：Windows 用 `dll "名称";`，macOS 用 `macho "装载路径";`，例如 `macho "/usr/lib/libSystem.B.dylib";`。
- 之后每行 `symbol 名称;` 声明一个符号。每份清单声明一个库，至少一个符号。

## 默认清单

Mach-O 和 COFF 目标的描述用 `imports.from 文件名;` 引用同目录的默认清单。发布包把它们和目标描述放在一起。

| 目标 | 默认清单 | 库 | 内容 |
| --- | --- | --- | --- |
| `aarch64-macos-lp64`、`x86-64-macos-lp64` | `libsystem.imports` | `/usr/lib/libSystem.B.dylib` | 编译器运行时用到的 54 个符号，例如 `write`、`fopen`、`memcpy`、`realloc` |
| `x86-64-windows-llp64` | `kernel32.imports` | `KERNEL32.dll` | `ExitProcess`、`GetCurrentProcessId`、`GetCurrentThreadId`、`GetStdHandle`、`WriteFile`、`RtlLookupFunctionEntry` |

程序引用默认清单之外的平台函数时，链接报未定义符号，例如 `undefined Mach-O symbol: puts` 或 `undefined COFF symbol: IsWindow`。这时需要添加清单。

## 添加清单

| 入口 | 写法 | 路径基准 |
| --- | --- | --- |
| 单文件编译、对象链接 | `--import-library=FILE`，可以重复 | 当前工作目录 |
| `ccx build`、`ccx test` | 清单指令 `import-library 路径`，可以重复 | 当前工作目录 |
| 目标默认清单 | 目标描述中的 `imports.from` | 目标描述所在目录 |

链接时先读取目标的默认清单，再按命令行或构建清单中的顺序读取添加的清单。

导入清单只在生成可执行文件时使用。`--import-library` 与 `--emit=obj` 或 `--emit=ir` 同用时报 `import libraries require executable output`。对象中的外部符号可以保持未解析，到最终链接时再读取清单。只修改导入清单时，缓存中的对象仍可复用，重新链接即可。

### macOS 示例

默认清单没有 `puts`。为它补一份清单，库仍然是 `libSystem`：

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
./greet
```

程序输出 `hello from libSystem`。

### Windows 示例

PE 程序可以导入多个 DLL。用上文的 `user32.imports` 为程序添加 `USER32.dll`：

```ccx title="window.ccx"
module example.window;

extern "C" int IsWindow(void *window);

int main(void) {
    return IsWindow(0) != 0 ? 1 : 0;
}
```

```sh
ccx --target=x86-64-windows-llp64 --emit=exe --import-library=user32.imports window.ccx -o window.exe
```

用构建清单时写 `import-library`，结果与命令行相同。`target` 是目标描述的路径，取得方法见[安装](/start/install/)：

```text title="window.build"
target targets/x86-64-windows-llp64.target
import-library user32.imports
module example.window window.ccx
entry example.window
output window.exe
```

```sh
ccx build window.build
```

生成的 `window.exe` 从 `KERNEL32.dll` 导入 `ExitProcess`，从 `USER32.dll` 导入 `IsWindow`。

## 限制与诊断

- **macOS 只能链接一个动态库。** 添加的清单也必须指向 `/usr/lib/libSystem.B.dylib`，否则报错：

  ```text
  other.imports:2:7: multiple Mach-O libraries are unsupported: /usr/lib/libz.1.dylib
  ```

- **符号不能重复。** 同一符号出现在两份清单中时，报出后一处声明的位置：

  ```text
  dup.imports:3:8: duplicate library import: write in /usr/lib/libSystem.B.dylib
  ```

- 较早的目标描述可以继续使用内联写法 `libsystem 符号;` 或 `dll DLL名 符号;`。

各平台的用法见 [macOS](/targets/macos/) 和 [Windows x64](/targets/windows/)，导入表和调用桩的生成方式见[对象与链接](/internals/linking/)。
