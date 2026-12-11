---
title: ccx 命令行
description: ccx 的子命令、全部选项、输入模式推断、目标查找规则和诊断格式。
sources:
  - src/cli.ccx
  - src/cli_api.ccx
  - src/main.ccx
  - runtime/args.ccx
  - LANGUAGE.md#命令行版本与目标查找
  - LANGUAGE.md#单个模块文件
  - DESIGN.md#编译与验收
  - DESIGN.md#零依赖与自举
  - RELEASE.md#版本命令与目标查找
  - RELEASE.md#发布包
  - src/build.ccx
  - DESIGN.md#开发门禁
sourceCommit: befacc2
---

`ccx` 按第一个参数选择子命令。第一个参数不是下表中的子命令时，整条命令按直接编译解析。

| 命令 | 用途 |
| --- | --- |
| `ccx [选项] 输入... -o 输出` | 直接编译一个模块文件或文本 IR，或者链接对象 |
| `ccx build 清单 [选项]` | 按[构建清单](/tools/build-manifest/)编译多模块程序 |
| `ccx test 清单 [选项]` | 编译并运行原生单元测试，见 [ccx test 与覆盖率](/tools/test-and-coverage/) |
| `ccx target check 文件` | 检查一个目标描述文件 |
| `ccx --version` | 输出版本号 |

第一个参数为 `build` 或 `test` 时总是按子命令解析。要直接编译名为 `build` 或 `test` 的 IR 文件，写成 `./build` 或 `./test`。

`ccx` 没有帮助选项。`ccx --help` 和 `ccx -h` 都按未知参数报错，以状态 1 退出。不带参数运行 `ccx` 时，标准错误输出直接编译的用法行，同样以状态 1 退出。

## 参数写法

所有子命令使用同一套参数规则：

- 带值的长选项写成 `--name=值`，例如 `--target=aarch64-macos-lp64`。写成 `--target aarch64-macos-lp64` 时，`--target` 按未知参数报错。
- `-o` 的值是下一个参数，例如 `-o build/app`。`-obuild/app` 不被接受。
- 优化级别紧跟在 `-O` 之后，只接受 `-O0` 和 `-O1`。
- 以 `-` 开头的参数一律按选项处理，没有 `--` 结束标记，也不能合并短选项。文件名以 `-` 开头时写成 `./-name`。
- 选项和输入可以按任意顺序排列。
- 除特别说明的选项外，每个选项至多出现一次。直接编译遇到重复或未知的选项时报告 `unsupported or duplicate argument`。空值按各选项的取值检查报错，例如 `--emit=` 报告 `unsupported output format`。`ccx build` 和 `ccx test` 直接拒绝空值。

## 诊断与退出状态

诊断写到标准错误。有源码位置时格式为 `文件:行:列: 消息: 细节`，只有文件时为 `文件: 消息: 细节`，没有位置时以 `ccx: ` 开头。

```text
ccx: unsupported or duplicate argument: --help
main.ccx:2:1: single-file compilation imports only target modules; use ccx build with a manifest: example.counter
```

| 退出状态 | 含义 |
| --- | --- |
| 0 | 成功 |
| 1 | 用法、读写、编译或链接错误 |

`ccx test` 另有约定：测试失败时以状态 1 退出，用法、编译和框架错误以状态 2 退出。

## 版本号

```sh
ccx --version
```

```text
ccx 0.2.0-dev
```

输出一行 `ccx 版本号`，以状态 0 退出。`--version` 必须是第一个参数，之后的参数不参与解析。放在其他位置时按未知参数报错。

## 直接编译

```text
ccx [--input=module|ir|obj] [--target=ID] [--target-file=FILE] [--emit=ir|obj|exe|bin]
    [--import-library=FILE] [--wasm-export=NAME=SYMBOL] [--coverage-map=FILE]
    [--runtime=none --startup=none|rv64.virt --entry-symbol=SYMBOL --memory-layout=FILE]
    [-O0|-O1] INPUT... -o OUTPUT
```

至少要给出一个输入和 `-o`，缺少任意一项时输出用法行。编译器打印的用法行没有给 `--input` 和 `--emit` 加方括号，但两者都可以省略。

```ccx title="hello.ccx"
module example.hello;

int main(void) {
    return 42;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe hello.ccx -o hello
./hello; echo $?    # 42
```

### 输入模式

输入模式决定如何读取输入。未给出 `--input` 时，只按第一个输入的文件名推断，其余输入沿用同一模式。

| 第一个输入 | 模式 | 输入个数 |
| --- | --- | --- |
| 以 `.ccx` 结尾 | `module`：单个模块文件 | 恰好 1 个 |
| 以 `.o` 或 `.obj` 结尾 | `obj`：链接对象 | 1 个或多个 |
| 以 `.c` 结尾 | 报错，CCX 不编译 C 源码 | |
| 其他文件名 | `ir`：[文本 IR](/tools/ir/) | 恰好 1 个 |

`--input=module`、`--input=ir` 和 `--input=obj` 显式指定模式，覆盖按扩展名的推断，也适用于以 `.c` 结尾的文件名。`--input=c` 报错。C 源码由 C 编译器编译，生成的对象再按 `obj` 模式链接。

```text
ccx: C sources are not compiled by ccx; compile them with a C compiler and link the object: foo.c
```

`module` 和 `ir` 模式收到多个输入，或 `--input` 的值不是上述三种之一时，报告 `compilation takes exactly one module or IR file`。

单个模块文件只能导入 `target.layout` 和 `target.linux`。导入其他源码模块时报错，多模块程序改用 `ccx build`。

### 选项

| 选项 | 取值 | 含义 | 默认 |
| --- | --- | --- | --- |
| `--input=MODE` | `module`、`ir`、`obj` | 指定输入模式 | 按第一个输入的文件名推断 |
| `--target=ID` | 目标 ID | 按下文的目标查找规则读取目标描述 | 见目标选择 |
| `--target-file=FILE` | 目标描述路径 | 直接读取该目标描述，路径相对于当前目录 | |
| `--emit=KIND` | `ir`、`obj`、`exe`、`bin` | 输出种类，见下表 | `obj` |
| `-o OUTPUT` | 路径 | 输出路径，必填 | |
| `-O0`、`-O1` | | IR 优化级别。`-O1` 只用于 `module` 和 `ir` 模式 | `-O0` |
| `--import-library=FILE` | 库导入清单路径 | 在目标默认库之外添加一份导入清单，见[平台库导入](/targets/import-libraries/)。可重复，按出现顺序读取，要求 `--emit=exe` | |
| `--wasm-export=NAME=SYMBOL` | 导出名和符号 | 指定 Wasm 模块的宿主导出项，见 [WebAssembly](/targets/wasm/)。可重复，只用于 `wasm32-none` | |
| `--coverage-map=FILE` | 路径 | 生成带覆盖率插桩的可执行文件，并把映射写到 `FILE`，见 [ccx test 与覆盖率](/tools/test-and-coverage/) | |
| `--runtime=none` | `none` | 裸机构建不链接运行时 | |
| `--startup=S` | `none`、`rv64.virt` | 裸机入口：由调用者提供，或由 CCX 生成 RV64 `virt` 启动桩 | |
| `--entry-symbol=SYMBOL` | 符号名 | 裸机 ELF 的入口符号 | |
| `--memory-layout=FILE` | 布局文件路径 | 裸机内存布局 | |

四个裸机选项只用于 `riscv64-none-lp64` 这类平台为 `none` 的 ELF 目标，并且要求 `--emit=exe`。生成裸机可执行文件时四项必须同时给出，用法见[裸机目标](/targets/bare-metal/)。这四项重复或为空时报告 `empty or duplicate bare ELF option`。

### 输出种类

| `--emit` | 输出 |
| --- | --- |
| `ir` | 经过验证的文本 IR。带 `-O1` 时写出优化后的 IR |
| `obj` | 目标格式的可重定位对象：ELF、Mach-O 或 COFF。`wasm32-none` 写出 CCX Wasm 对象 |
| `exe` | 可执行文件：Linux 静态 ELF、签名的 Mach-O、PE32+、裸机 ELF 或 Wasm 模块 |
| `bin` | 只含机器码区的原始字节，不含对象格式。不能包含全局对象和外部符号，`wasm32-none` 不支持 |

### 目标选择

| 模式 | 目标来源 |
| --- | --- |
| `module` | `--target` 或 `--target-file`。两者都省略时使用 `riscv64-linux-lp64` |
| `ir` | IR 文件的 `target` 行。给出 `--target` 时须与之相同，`--target-file` 指向的描述也须是同一个目标 |
| `obj` | 必须给出 `--target` 或 `--target-file`，没有默认值。每个对象须属于该目标 |

同时给出 `--target=ID` 和 `--target-file=FILE` 时读取 `FILE`，其中的目标 ID 须等于 `ID`。

`module` 模式的默认目标是 RV64 Linux。在 macOS 或其他架构上生成本机程序时要显式写 `--target`。

```text
add.ir:1:1: IR target does not match requested target: riscv64-linux-lp64
targets/other.target:1:1: target description does not match requested target: other
```

### 组合限制

| 限制 | 诊断 |
| --- | --- |
| `obj` 模式只能生成可执行文件 | `object linking requires --emit=exe` |
| `obj` 模式不接受 `-O1` | `optimization requires module or IR input` |
| `--import-library` 要求 `--emit=exe` | `import libraries require executable output` |
| `--coverage-map` 要求 `module` 模式和 `--emit=exe` | `coverage requires module executable output` |
| `--coverage-map` 只支持 Linux 和 macOS 目标 | `coverage requires a hosted executable` 或 `coverage output requires a Linux or macOS target` |
| `--coverage-map` 不能与 `-o` 相同 | `coverage map path matches executable output` |
| `--wasm-export` 只用于 Wasm 目标 | `--wasm-export requires a WebAssembly target` |
| `--wasm-export` 的值须为 `NAME=SYMBOL` | `expected --wasm-export=NAME=SYMBOL` |
| Wasm 目标不支持 `--emit=bin` | `WebAssembly target supports executable, object and IR output` |
| 裸机选项要求 `--emit=exe` 和平台为 `none` 的 ELF 目标 | `bare ELF options require executable output` 等 |
| 输出路径不能与任何输入、目标描述或导入清单相同 | `output path matches input` |
| Linux 托管可执行文件保留 `_start` | `symbol reserved by executable startup` |

输出的上级目录必须已经存在，否则报告 `cannot open output`。输出先写入同目录的临时文件，再改名替换目标路径。失败时原有文件保持不变。

### 示例

从模块经文本 IR 和对象生成可执行文件：

```sh
mkdir -p build
ccx --target=aarch64-macos-lp64 --emit=ir hello.ccx -o build/hello.ir
ccx --emit=obj build/hello.ir -o build/hello.o
ccx --target=aarch64-macos-lp64 --emit=exe build/hello.o -o build/hello
./build/hello; echo $?    # 42
```

第二条命令的目标来自 IR 的 `target` 行。第三条命令链接对象，必须给出 `--target`。

为其他目标生成产物只需改变 `--target`：

```sh
ccx --target=x86-64-linux-lp64 --emit=exe hello.ccx -o build/hello-x86-64-linux
ccx --target=x86-64-windows-llp64 --emit=exe hello.ccx -o build/hello.exe
ccx --target=riscv64-none-lp64 --emit=obj hello.ccx -o build/hello-bare.o
```

## 目标查找

`--target=ID` 按以下顺序查找目标描述：

1. 编译器的实际路径为 `DIR/bin/ccx`，且存在 `DIR/BUILDINFO` 时，读取 `DIR/lib/ccx/targets/ID.target`。
2. 不满足第 1 项，或者该文件不存在时，读取当前目录下的 `targets/ID.target`。

判断第 1 项时会解析符号链接，因此指向 `bin/ccx` 的链接同样找到自带的目标描述。复制到其他位置的编译器，以及仓库中的 `./ccx` 和自举各代编译器，都只查找当前目录的 `targets/`。两处都找不到时，诊断给出第 2 项的路径：

```text
targets/bogus.target: cannot open input
```

目标 ID 只能包含字母、数字、`-` 和 `_`，长度小于 80 字节，否则报告 `expected a valid target ID or --target-file`。读到的描述中 `target` 行的 ID 须与请求的 ID 相同。

`--target-file=FILE` 和构建清单中的 `target` 使用显式路径，不参与上述查找。同名的 `.target.reloc`、`imports.from` 引用的导入清单和 `rules.from` 引用的目标描述都从该描述所在的目录读取。

### 安装后的目标描述位置

| 安装方式 | 目标描述目录 |
| --- | --- |
| 解压发布包 `ccx-版本-目标.tar.gz` | `ccx-版本-目标/lib/ccx/targets/` |
| 用 `install.sh` 安装到 `PREFIX` | `PREFIX/lib/ccx/版本/lib/ccx/targets/`。`PREFIX/bin/ccx` 是指向 `PREFIX/lib/ccx/版本/bin/ccx` 的符号链接 |

`ccx build` 和 `ccx test` 只接受目标描述路径。用下面的命令从 `PATH` 中的 `ccx` 找到这个目录：

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ls "$CCX_TARGETS"
```

目录中包含全部目标描述，各目标的说明见[支持的目标](/targets/support/)。

| 目标 ID | 输出 |
| --- | --- |
| `riscv64-linux-lp64` | RV64 Linux 静态 ELF |
| `aarch64-linux-lp64` | AArch64 Linux 静态 ELF |
| `x86-64-linux-lp64` | x86-64 Linux 静态 ELF |
| `aarch64-macos-lp64` | ARM64 macOS Mach-O |
| `x86-64-macos-lp64` | x86-64 macOS Mach-O |
| `x86-64-windows-llp64` | Windows x64 COFF 对象和 PE32+ 程序 |
| `riscv64-none-lp64` | RV64 裸机 ELF |
| `wasm32-none` | WebAssembly Core 1.0 模块 |

## 构建子命令

```text
ccx build MANIFEST [--target-file=FILE] [--emit=obj|host-c] [--cache-dir=DIR] [--stats=FILE]
    [--coverage-map=FILE] [-O0|-O1] [-o OUTPUT]
```

清单路径必须紧跟在 `build` 之后。清单格式、模块选择和缓存见[构建清单](/tools/build-manifest/)。

| 选项 | 取值 | 含义 | 默认 |
| --- | --- | --- | --- |
| `--target-file=FILE` | 目标描述路径 | 覆盖清单的 `target` | 清单的 `target` |
| `-o OUTPUT` | 路径 | 覆盖清单的 `output` | 清单的 `output` |
| `--emit=KIND` | `obj`、`host-c` | `obj` 把可达模块写成一个对象。`host-c` 写出开发验证使用的 C 投影：可达模块使用受管类型或 `foreach` 时，从验证后的 IR 生成包含全部已选模块的一个 C 编译单元，否则只支持有限的模块形式，见[构建清单](/tools/build-manifest/) | 可执行文件 |
| `--cache-dir=DIR` | 目录 | 保存和复用模块接口及对象，只用于可执行输出 | 不使用缓存 |
| `--stats=FILE` | 路径 | 写出分阶段耗时和模块统计，只用于可执行输出 | |
| `--coverage-map=FILE` | 路径 | 生成带覆盖率插桩的可执行文件，不能与 `--cache-dir` 同用 | |
| `-O0`、`-O1` | | IR 优化级别，`host-c` 只接受 `-O0` | `-O0` |

`ccx build` 不接受 `--target=ID`。需要按目标 ID 选择时，写出该目标描述的路径：

```sh
ccx build app.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
```

参数错误时，`ccx build` 输出它的用法行，包括 `--target=ID` 等未知选项、重复选项、空值和缺少清单。`-O` 的取值错误单独报告。

```text
ccx: usage: ccx build MANIFEST [--target-file=FILE] [--emit=obj|host-c] [--cache-dir=DIR] [--stats=FILE] [--coverage-map=FILE] [-O0|-O1] [-o OUTPUT]
```

## 测试子命令

```text
ccx test MANIFEST [--list] [--filter=PATTERN] [--mutate] [--min-mutation-score=PERCENT]
    [--mutation-batch-size=N] [--target-file=FILE] [--runner=PROGRAM] [--start-timeout-ms=N]
    [--timeout-ms=N] [--timeout-multiplier=K] [--jobs=N] [--coverage-map=FILE] [-O0|-O1]
```

清单路径必须紧跟在 `test` 之后。各选项的取值、默认值、输出和退出状态见 [ccx test 与覆盖率](/tools/test-and-coverage/)。`ccx test` 同样不接受 `--target=ID`，目标来自清单的 `target` 或 `--target-file`。

## 检查目标描述

```sh
ccx target check "$CCX_TARGETS/aarch64-macos-lp64.target"
```

读取并检查一个目标描述，包括它引用的规则描述、`.target.reloc` 和库导入清单。检查通过时不输出内容，以状态 0 退出。失败时输出诊断，以状态 1 退出。

```text
build/broken.target:2:1: expected token: endian
```

这个子命令要求恰好一个文件参数。参数个数不对时，整条命令按直接编译解析，并输出直接编译的用法行。
