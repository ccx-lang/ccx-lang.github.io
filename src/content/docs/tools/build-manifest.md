---
title: 构建清单
description: 构建清单的格式和全部指令，命令行与清单的覆盖关系，以及模块接口缓存。
sources:
  - src/build.ccx
  - src/object.ccx
  - src/cli.ccx
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#私有定义的引用检查
  - LANGUAGE.md#裸机构建
  - LANGUAGE.md#webassembly
  - LANGUAGE.md#原生单元测试
  - DESIGN.md#模块构建
  - DESIGN.md#零依赖与自举
  - DESIGN.md#平台库导入清单
  - DESIGN.md#受管堆运行时
  - DESIGN.md#开发门禁
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md
  - runtime/heap_abi.ccx
  - runtime/managed_heap.ccx
  - tools/package_release.py
sourceCommit: befacc2
---

构建清单是一个文本文件，登记程序由哪些模块组成、使用哪个目标描述以及产物写到哪里。`ccx build 清单` 按清单编译并链接，`ccx test 清单` 用同样的清单编译和运行测试。命令的全部选项见 [ccx 命令行](/tools/cli/)。

## 示例

```ccx title="counter.ccx"
module example.counter;

export struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }

    int get(void) const {
        return self->value;
    }
}
```

```ccx title="main.ccx"
module example.main;
import example.counter as counter;

int main(void) {
    struct counter::Counter c = {0};
    c.add(42);
    return c.get();
}
```

```text title="example.build"
# 两个模块组成的程序
module example.counter counter.ccx
module example.main main.ccx
entry example.main
output build/example
```

清单中没有写 `target`，目标描述在命令行用 `--target-file` 给出。`CCX_TARGETS` 的求法见 [ccx 命令行](/tools/cli/)。

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
mkdir -p build
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/example; echo $?    # 42
```

## 文件格式

- 每行一条指令，写成 `指令 值`。指令和值之间用空格或制表符分隔。
- 行首和行尾的空格、制表符和回车被忽略。值是指令之后的整行剩余部分，可以包含空格，不支持引号和转义。
- 空行和首个非空白字符为 `#` 的行是注释。`#` 出现在行中其他位置时属于值，例如 `target a.target # 注释` 的值是 `a.target # 注释`。
- 清单中的路径相对于运行 `ccx` 的当前目录，而不是清单所在的目录。
- 指令错误的诊断带有清单路径和行号，例如 `t.build:2:1: duplicate manifest target`。

| 指令 | 语法 | 可否重复 | 用途 |
| --- | --- | --- | --- |
| `target` | `target 路径` | 否 | 目标描述文件 |
| `output` | `output 路径` | 否 | 默认产物路径 |
| `module` | `module 模块名 路径` | 是，模块名不能重复 | 登记模块源码 |
| `entry` | `entry 模块名` | 否 | 选择提供 `main` 的入口模块 |
| `link` | `link 模块名` | 是 | 把模块纳入构建，即使没有被导入 |
| `test` | `test 模块名` | 是 | 登记独立测试模块 |
| `test-source` | `test-source 模块名 路径` | 是，每个模块至多一次 | 为模块登记私有实现测试文件 |
| `import-library` | `import-library 路径` | 是，至多 64 条 | 添加库导入清单 |
| `wasm-export` | `wasm-export 导出名 符号` | 是，至多 128 条 | Wasm 模块的宿主导出项 |
| `runtime` | `runtime none` | 否 | 裸机构建不链接运行时 |
| `startup` | `startup none` 或 `startup rv64.virt` | 否 | 裸机入口 |
| `entry-symbol` | `entry-symbol 符号` | 否 | 裸机 ELF 入口符号 |
| `memory-layout` | `memory-layout 路径` | 否 | 裸机内存布局文件 |

清单至少要有一条 `module`。未知指令报告 `unknown manifest directive`，指令缺少值时报告 `missing manifest directive value`。已移除的 `source` 指令报错，C 源码由 C 编译器编译后以对象链接。

## 指令

### `target`

```text
target targets/aarch64-macos-lp64.target
```

指定目标描述文件，路径相对于当前目录。值只能是路径，不按目标 ID 查找。写成 `target aarch64-macos-lp64` 时，`ccx` 把它当作当前目录下的文件名读取：

```text
aarch64-macos-lp64: cannot open input
```

命令行的 `--target-file=FILE` 覆盖这一项。`ccx build` 和 `ccx test` 都不接受 `--target=ID`。清单和命令行都没有给出目标描述时报告 `manifest requires a target description`。

安装后的编译器自带的目标描述不在固定的系统路径，位置随安装方式变化，见 [ccx 命令行](/tools/cli/)。可以选择以下写法之一：

- 清单省略 `target`，每次在命令行给出 `--target-file="$CCX_TARGETS/ID.target"`。同一份清单可以构建不同目标。
- 在 `target` 中写入本机的绝对路径，例如 `target /home/me/.local/lib/ccx/0.2.0/lib/ccx/targets/x86-64-linux-lp64.target`。清单因此只适用于这台机器和这个版本。
- 把目标描述复制到项目的 `targets/` 目录，写相对路径。被引用的文件从同一目录读取，要一起复制：同名的 `.target.reloc`、`imports.from` 引用的导入清单和 `rules.from` 引用的描述。例如 `aarch64-macos-lp64.target` 还需要 `aarch64-linux-lp64.target` 和 `libsystem.imports`，缺少时报告 `targets/libsystem.imports: cannot open input` 等。Linux 目标要连同自己的 `.target.reloc` 复制，否则无法链接外部 ELF 对象。

### `output`

```text
output build/example
```

指定默认产物路径。命令行的 `-o` 覆盖这一项。两者都没有时报告 `manifest requires an output path`。产物的上级目录必须已经存在，否则报告 `cannot open output`。

### `module`

```text
module example.counter src/counter.ccx
```

登记一个模块及其源码路径。模块名由点分隔的段组成，每段以字母或下划线开头，后续可包含字母、数字和下划线，全名少于 80 字节。源码的 `module` 声明须与登记的名称一致。

| 错误 | 诊断 |
| --- | --- |
| 模块名或路径缺失 | `expected a module name and source path` |
| 模块名不合法 | `invalid manifest module name` |
| 以 `target.` 开头 | `module name reserved for target declarations`，该前缀留给 `target.layout` 等目标模块 |
| 同名模块重复登记 | `duplicate module in manifest` |

一份清单至多登记 1024 个模块。模块之间的依赖由源码中的 `import` 声明，清单不登记依赖。

### `entry`

```text
entry example.main
```

选择提供 `main` 的模块，并把它作为构建的根。生成托管可执行文件时需要这一项。没有 `entry` 时，私有的 `main` 报告未引用，`extern "C"` 定义的 `main` 报告 `module entry must be selected by the build manifest`。

`entry` 只在生成可执行文件时决定程序入口。`--emit=obj` 也可使用 `entry` 选择构建的根。Wasm 目标没有程序入口，清单中出现 `entry` 时报错。

### `link`

```text
link example.impl
```

把模块作为构建的根，即使入口模块没有导入它。常用于纳入只通过 `extern "C"` 符号使用的实现模块。重复登记同一模块不报错。

```ccx title="app.ccx"
module example.app;

extern "C" int increment(int value);

int main(void) {
    return increment(41);
}
```

```ccx title="impl.ccx"
module example.impl;

extern "C" int increment(int value) {
    return value + 1;
}
```

```text title="link.build"
module example.app app.ccx
module example.impl impl.ccx
entry example.app
link example.impl
output build/app
```

```sh
ccx build link.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/app; echo $?    # 42
```

去掉 `link` 一行后，`example.impl` 不在构建中，链接时报告 `undefined Mach-O symbol: increment`。

### `test` 和 `test-source`

```text
test tests.math
test-source app.parse tests/parse_test.ccx
```

`test 模块名` 把一个已登记的模块标记为独立测试模块。`test-source 模块名 路径` 为已登记的模块指定一个测试文件，测试文件的 `module` 声明与被测模块同名，可以访问它的私有定义。

| 规则 | 诊断 |
| --- | --- |
| `test` 的模块须已登记，且不能重复 | `invalid or duplicate test root` |
| `test-source` 的模块须已登记 | `test-source requires a declared module` |
| 每个模块至多一个 `test-source` | `duplicate test-source for module` |
| 同一模块不能同时使用 `test` 和 `test-source` | `module cannot use both test and test-source` |
| Wasm 目标不支持 `test-source` | `WebAssembly build does not support test-source` |

`ccx build` 不读取 `test-source` 文件，也不把 `test` 模块作为根。普通构建中的模块使用测试语法时报错。`ccx test` 要求清单至少有一个 `test` 或 `test-source`。测试的写法见[测试声明](/reference/tests/)，运行方式见 [ccx test 与覆盖率](/tools/test-and-coverage/)。

### `import-library`

```text
import-library extra.imports
```

在目标默认库之外添加一份库导入清单，用于可执行文件和测试程序的链接。可以重复，目标默认库先读取，随后按登记顺序读取。生成对象时不读取这些清单。格式和用途见[平台库导入](/targets/import-libraries/)。

### `wasm-export`

```text
wasm-export run run
wasm-export step app.math::step
wasm-export memory @memory
```

为 `wasm32-none` 的可执行模块登记宿主导出项。第一个值是导出名，其后是符号：C 链接名直接书写，模块中的函数写成 `模块名::函数名`，`@memory` 导出线性内存。其他目标使用这一指令时报告 `wasm-export requires WebAssembly output`。详见 [WebAssembly](/targets/wasm/)。

### 裸机指令

```text
runtime none
startup rv64.virt
entry-symbol _start
memory-layout board.layout
```

`runtime`、`startup`、`entry-symbol` 和 `memory-layout` 用于平台为 `none` 的 ELF 目标，与直接编译的 `--runtime`、`--startup`、`--entry-symbol` 和 `--memory-layout` 含义相同。生成裸机可执行文件时四项必须同时给出。任何一项重复或为空时报告 `empty or duplicate bare ELF option`。

这些指令只用于可执行输出。清单含有它们时，`ccx build --emit=obj` 报告 `bare ELF options require executable output`。启动方式和布局文件格式见[裸机目标](/targets/bare-metal/)。

## 模块选择

构建从根模块出发，沿 `import` 找到所有可达模块，只编译这些模块。

| 命令 | 根模块 |
| --- | --- |
| `ccx build` | `entry` 和全部 `link`。两者都没有时，为除测试模块外的全部已登记模块 |
| `ccx test` | 全部 `test`、带 `test-source` 的模块和全部 `link` |

根中找不到登记模块时报告 `unknown entry module` 或 `unknown linked module`。可达模块中的私有函数、方法和对象必须从根可达，规则见[模块与名称](/reference/modules/)。

## 受管堆程序

使用 `heap` 或 `weak heap` 的程序，要在清单中登记受管堆运行时和一个分配器。编译器把堆的分配、访问、复制和释放降低为对 `__ccx_heap_` 前缀函数的调用，这些函数由运行时模块提供。只用 `span` 借用普通数组的程序不需要运行时，也可以直接编译单个模块文件。语言规则见[受管堆与借用](/reference/heap/)，运行时的实现见[受管堆运行时](/internals/managed-heap/)。

| 模块名 | 源码 | 用途 | 清单写法 |
| --- | --- | --- | --- |
| `runtime.managed_heap` | `runtime/managed_heap.ccx` | 句柄表、代次校验和引用计数 | `module` |
| `runtime.heap_abi` | `runtime/heap_abi.ccx` | 编译器调用的入口，持有程序的句柄表 | `module` 和 `link` |
| `runtime.heap_clear` | `runtime/heap_clear_darwin.ccx` 或 `runtime/heap_clear.ccx` | 将没有初值的分配清零 | `module`，两个文件选一个 |
| 分配器 | macOS 可用 `runtime/heap_hosted.ccx`，模块名 `runtime.heap_hosted`。其他目标用自己的模块 | 实现 `__ccx_heap_resize` | `module` 和 `link` |

- 程序不导入 `runtime.heap_abi` 和分配器模块，要用 `link` 把它们纳入构建。`runtime.managed_heap` 由 `runtime.heap_abi` 导入，`runtime.heap_clear` 由 `runtime.managed_heap` 导入，只需用 `module` 登记。
- 运行时模块的名称要与上表一致，运行时源码按这些名称声明和导入。`__ccx_heap_` 前缀的 C 链接名只能由 `runtime.heap_abi` 声明，`__ccx_heap_resize` 除外。其他模块声明这类名称时报 `reserved heap runtime symbol`。
- `runtime/heap_clear_darwin.ccx` 调用 libSystem 的 `memset`，只用于 macOS。`runtime/heap_clear.ccx` 按 8 字节的字清零，不依赖系统库，所有原生目标都可以使用。两个文件都声明 `runtime.heap_clear`，一份清单只登记其中一个。

缺少运行时模块时，构建在链接或导入时报错：

| 遗漏 | macOS 上的诊断 |
| --- | --- |
| `link runtime.heap_abi` | `heap.ccx: undefined Mach-O symbol: __ccx_heap_allocate` |
| 分配器模块或它的 `link` | `runtime/heap_abi.ccx: undefined Mach-O symbol: __ccx_heap_resize` |
| `module runtime.heap_clear ...` | `runtime/managed_heap.ccx:3:1: unknown imported module: runtime.heap_clear` |

Linux 目标把 `undefined Mach-O symbol` 报为 `undefined linked symbol`，Windows 目标报为 `undefined COFF symbol`。

### 运行时模块从哪里来

发布包只含编译器、目标描述和文档，不含 `runtime/` 下的模块。用 `install.sh` 安装或解压发布包得到的编译器，都需要从对应版本的 ccx 源码取得这些文件。受管堆目前只在开发版中提供，v0.1.0 不支持。

运行时模块提供编译器调用的入口，要与编译器取自同一版本。按[安装](/start/install/)中“从源码构建”一节构建开发版后，从同一份源码检出复制：

```sh
CCX_SRC=$HOME/src/ccx    # 构建编译器所用的 ccx 源码检出
mkdir -p runtime
cp "$CCX_SRC"/runtime/managed_heap.ccx "$CCX_SRC"/runtime/heap_abi.ccx \
   "$CCX_SRC"/runtime/heap_clear.ccx "$CCX_SRC"/runtime/heap_clear_darwin.ccx \
   "$CCX_SRC"/runtime/heap_hosted.ccx runtime/
```

清单中的路径相对于运行 `ccx` 的当前目录，下面的示例都在项目根目录运行。

### macOS 宿主分配器

macOS 程序可以用 `runtime.heap_hosted`，它通过 libSystem 的 `realloc` 和 `free` 实现分配器。

```ccx title="heap.ccx"
module example.heap;

static heap int evens(unsigned count)
{
    heap int values[count];
    foreach (i, value in values)
        value = (int)(2 * i);
    return values;
}

static int sum(span const int values)
{
    int total = 0;
    foreach (value in values)
        total += value;
    return total;
}

int main(void)
{
    heap int values = evens(7);
    if (!values)
        return 1;
    return sum(values);
}
```

```text title="heap.build"
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear_darwin.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module runtime.heap_hosted runtime/heap_hosted.ccx
module example.heap heap.ccx
link runtime.heap_abi
link runtime.heap_hosted
entry example.heap
output build/heap
```

```sh
mkdir -p build
ccx build heap.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/heap; echo $?    # 42
```

`evens` 分配 7 个元素并写入 0、2、4 直到 12，返回时把拥有型引用交给 `main`。`sum` 通过 `span` 借用这些元素，结果为 42。`main` 返回时释放最后一份引用。

### 自定义分配器

macOS 以外的目标没有可用的宿主分配器，清单要提供一个定义 `__ccx_heap_resize` 的模块：

```ccx
extern "C" void *__ccx_heap_resize(void *memory, unsigned long long size);
```

- `memory` 为空且 `size` 为正时，分配一块新内存。
- `size` 为零时，释放 `memory` 并返回空地址。
- `memory` 不为空且 `size` 为正时，调整原块的大小并保留原有内容。失败时原块保持不变，返回空地址。
- 返回的内存满足目标上任何对象的对齐要求。
- 分配器在第一次分配前就要可用，并且不能回头使用受管堆。

下面的分配器从一块 64 KiB 的静态数组中依次划出内存，每块前面用一个字记录大小。它不回收释放的内存，只适合演示和短时运行的程序。

```ccx title="pool.ccx"
module example.pool;

static unsigned long long storage[8192];
static unsigned long long used;

/* Bump allocator: every block starts with a word holding its size. Released blocks are not reused. */
extern "C" void *__ccx_heap_resize(void *memory, unsigned long long size)
{
    if (size == 0)
        return 0;
    unsigned long long words = (size + 7) / 8 + 1;
    if (words > sizeof storage / sizeof storage[0] - used)
        return 0;
    unsigned long long *block = &storage[used];
    used += words;
    block[0] = size;
    unsigned char *payload = (unsigned char *)(block + 1);
    if (memory != 0) {
        const unsigned char *old = memory;
        unsigned long long old_size = ((const unsigned long long *)memory)[-1];
        for (unsigned long long i = 0; i < old_size && i < size; ++i)
            payload[i] = old[i];
    }
    return payload;
}
```

清单改用按字清零的 `runtime/heap_clear.ccx`，并用 `link` 纳入分配器模块：

```text title="heap-pool.build"
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module example.pool pool.ccx
module example.heap heap.ccx
link runtime.heap_abi
link example.pool
entry example.heap
output build/heap
```

```sh
ccx build heap-pool.build --target-file="$CCX_TARGETS/x86-64-linux-lp64.target" -o build/heap-linux
```

同一份清单可以为三个 Linux 目标、两个 macOS 目标和 `x86-64-windows-llp64` 生成程序。在 Linux 和 macOS 上运行时退出状态为 42。裸机程序还要加上裸机指令，见[RV64 裸机](/targets/bare-metal/)。WebAssembly 目标目前不能链接受管堆运行时，见 [WebAssembly](/targets/wasm/)。

## 命令行与清单

| 清单 | 命令行 | 关系 |
| --- | --- | --- |
| `target 路径` | `--target-file=FILE` | 命令行覆盖清单 |
| `output 路径` | `-o OUTPUT` | 命令行覆盖清单。`ccx test` 不使用 `output` |
| 无 | `--target=ID` | 两个清单命令都不接受 |
| `import-library` | 无 | 清单构建只能在清单中登记，直接编译使用 `--import-library` |
| `wasm-export` | 无 | 清单构建只能在清单中登记，直接编译使用 `--wasm-export` |
| 裸机四项 | 无 | 清单构建只能在清单中登记，直接编译使用同名选项 |
| 无 | `--emit`、`--cache-dir`、`--stats`、`--coverage-map`、`-O1` | 只能在命令行给出 |

## 输出

| `ccx build` 的输出 | 选项 |
| --- | --- |
| 可执行文件 | 默认 |
| 一个包含全部可达模块的对象 | `--emit=obj` |
| 开发验证使用的 C 投影 | `--emit=host-c`。可达模块使用 `heap`、`weak heap`、`span` 或 `foreach` 时，从验证后的 IR 生成一个包含全部已选模块的 C 编译单元。其他清单只支持使用 C 链接声明的单个实现模块及其声明接口，有声明接口时另在输出旁写出 `输出.deps.h` |

`--emit=obj` 生成的对象可以与其他对象一起交给 `ccx --input=obj --emit=exe` 链接：

```sh
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" --emit=obj -o build/example.o
ccx --target=aarch64-macos-lp64 --emit=exe build/example.o -o build/example-linked
./build/example-linked; echo $?    # 42
```

构建在写出任何文件前检查路径。产物、`--stats` 文件、`--coverage-map` 文件和 `host-c` 的 `.deps.h` 不能与清单、目标描述、内存布局文件、库导入清单、登记的源码或彼此相同。

```text
example.build: output path matches input: main.ccx
```

每个输出先写入同一目录下的临时文件，设置权限后改名替换目标路径。可执行文件的权限为 0755，其他输出为 0666 去掉 umask。写出失败时原有文件保持不变。

## 模块缓存

`--cache-dir=DIR` 为每个模块保存解析后的接口和生成的对象。再次构建时，校验通过的记录直接恢复声明和对象，跳过该模块的语义分析和代码生成。

```sh
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" \
    --cache-dir=build/cache --stats=build/cold.stats
ccx build example.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" \
    --cache-dir=build/cache --stats=build/warm.stats
grep module build/warm.stats
```

```text
module example.counter reused
module example.main reused
```

缓存键包含以下内容，任何一项变化都使该模块重新编译：

- 缓存格式版本和编译器可执行文件的内容。
- 目标描述及其引用的规则，以及优化级别。
- 模块名、模块是否为 `entry`、模块源码。
- 每个直接导入的别名、模块名和公开接口摘要。

公开接口摘要来自模块公开的声明、结构体布局和方法签名，不含私有调用关系。只修改函数体时，被修改的模块重新编译，它的导入方继续复用。修改公开接口时，直接导入方也重新编译。缓存同时保存模块的引用关系，每次构建都按当次清单重新做私有定义检查。Mach-O 和 COFF 的缓存键不含库导入清单，修改导入清单后用缓存对象重新链接即可。

| 行为 | 说明 |
| --- | --- |
| 目录 | 不存在时连同上级目录一起创建。路径不是目录或无法创建时，构建在写出产物前失败，报告 `cannot create directory` |
| 记录 | 每个模块一个文件，以缓存键的十六进制命名，权限 0600 |
| 并发 | 多个构建可以共用同一目录，记录以原子方式发布 |
| 失败 | 单条记录发布失败不影响本次构建 |
| 限制 | 只用于可执行输出，不能与 `--emit=obj`、`--emit=host-c` 或 `--coverage-map` 同用 |

## 构建统计

`--stats=FILE` 写出本次构建的统计，只用于可执行输出，可以不带 `--cache-dir` 单独使用。

```text
scanned 2
analyzed 0
generated 0
reused 2
scan_ns 51000
analyze_ns 200000
objects_ns 16000
link_ns 1076000
total_ns 5345000
module example.counter reused
module example.main reused
```

| 行 | 含义 |
| --- | --- |
| `scanned` | 扫描开头以建立依赖图的模块数 |
| `analyzed` | 做了语义分析的模块数，缓存命中的模块不计入 |
| `generated`、`reused` | 新生成和从缓存复用的模块对象数 |
| `scan_ns` 至 `link_ns` | 扫描、语义分析（含缓存校验和接口恢复）、对象生成和链接各阶段的纳秒耗时 |
| `total_ns` | 总耗时 |
| `module 名称 generated` 或 `reused` | 每个模块的对象来源 |
