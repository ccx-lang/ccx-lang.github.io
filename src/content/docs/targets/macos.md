---
title: macOS
description: 为 Apple Silicon 和 Intel macOS 生成签名的 Mach-O 程序，调用 libSystem，在 Rosetta 中运行 x86-64 产物，并链接 Clang 对象。
sources:
  - README.md
  - DESIGN.md#平台库导入清单
  - DESIGN.md#macos-自举
  - DESIGN.md#零依赖与自举
  - RELEASE.md#一键安装
  - RELEASE.md#范围
  - tests/CI.md#当前任务矩阵
  - targets/aarch64-macos-lp64.target
  - targets/x86-64-macos-lp64.target
  - targets/libsystem.imports
  - DESIGN.md#受管堆运行时
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md
  - README.md#受管堆示例
  - runtime/heap_hosted.ccx
  - runtime/heap_clear_darwin.ccx
  - tests/CI.md#检查分类与放置
sourceCommit: befacc2
---

CCX 为两个 macOS 目标生成签名的 Mach-O 可执行文件和 Mach-O 对象。产物只依赖系统的 `dyld` 和 `libSystem`，最低系统版本为 macOS 11.0。两个目标都通过了三代自举验证。

| 目标 ID | 处理器 | `target.arch` | `target.abi` |
| --- | --- | --- | --- |
| `aarch64-macos-lp64` | Apple Silicon（ARM64） | `aarch64` | `darwin` |
| `x86-64-macos-lp64` | Intel（x86-64），在 Apple Silicon 上经 Rosetta 运行 | `x86_64` | `darwin` |

## 生成程序

macOS 程序可以调用导入清单中列出的 `libSystem` 函数，用 `extern "C"` 声明即可。

```ccx title="hello.ccx"
module example.hello;

extern "C" long write(int fd, const void *bytes, unsigned long size);
extern "C" unsigned long strlen(const char *text);

static bool print(const char *text) {
    unsigned long size = strlen(text);
    return write(1, text, size) == (long)size;
}

int main(int argc, char **argv) {
    const char *name = argc > 1 ? argv[1] : "macOS";
    if (!print("hello, ") || !print(name) || !print("\n"))
        return 1;
    return 0;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe hello.ccx -o hello
./hello CCX
```

程序输出 `hello, CCX`，以状态 0 退出。

## 签名与依赖

内置链接器直接生成签名的程序，不需要调用 Apple 的 `ld` 或 `codesign`：

- 用 SHA-256 生成 ad hoc 签名，写入确定性的 UUID。同一输入生成相同的字节。
- 从导入清单解析 `libSystem` 的函数，生成调用桩和装载时绑定。
- 输出先写入临时文件再改名替换，产物总是新文件。macOS 按文件缓存代码签名，运行过的旧程序不会让新产物在启动时被系统终止。

可以用系统工具检查结果：

```sh
codesign --verify --verbose hello
otool -L hello
```

```text
hello: valid on disk
hello: satisfies its Designated Requirement
hello:
	/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1.0.0)
```

ad hoc 签名没有经过 Apple 公证。用浏览器下载到其他 Mac 上的程序可能带有隔离属性，处理方法见[安装](/start/install/)。

## libSystem 导入清单

程序能调用哪些 `libSystem` 函数，由导入清单决定。两个 macOS 目标共用默认清单 `libsystem.imports`，它与目标描述放在同一目录，列出编译器运行时用到的 54 个符号，包括：

- 文件与进程：`fopen`、`fread`、`fwrite`、`fclose`、`write`、`close`、`rename`、`unlink`、`mkdir`、`fork`、`execvp`、`waitpid`、`exit`。
- 内存与字符串：`mmap`、`munmap`、`realloc`、`free`、`memcpy`、`memset`、`memcmp`、`strlen`、`strcmp`、`strchr`。

默认清单没有 `malloc`、`printf`、`puts` 等函数。引用清单之外的符号时，链接报错：

```text
greet.ccx: undefined Mach-O symbol: puts
```

用 `--import-library=FILE` 或构建清单的 `import-library` 补充符号。macOS 产物目前只能链接一个动态库，补充的清单也要指向 `/usr/lib/libSystem.B.dylib`。写法和示例见[平台库导入清单](/targets/import-libraries/)。

## 在 Rosetta 中运行 x86-64 程序

在 Apple Silicon 上生成的 `x86-64-macos-lp64` 程序由 Rosetta 2 转译运行，无需其他设置：

```sh
ccx --target=x86-64-macos-lp64 --emit=exe hello.ccx -o hello-x86
file hello-x86
./hello-x86 Rosetta
```

```text
hello-x86: Mach-O 64-bit executable x86_64
hello, Rosetta
```

系统尚未安装 Rosetta 时，可以运行 `softwareupdate --install-rosetta` 安装。`arch -x86_64 ./hello-x86` 也会以 x86-64 方式运行程序。CI 在 Intel Mac 和 Apple Silicon 的 Rosetta 上分别自举 x86-64 编译器，检查原生运行与转译运行的差异。

## 链接 Clang 对象

内置链接器可以链接同一架构的 Clang `MH_OBJECT` 对象。C 函数在 CCX 中用 `extern "C"` 声明：

```c title="add.c"
int add_c(int a, int b) { return a + b; }
```

```ccx title="use.ccx"
module example.use;

extern "C" int add_c(int a, int b);

int main(void) {
    return add_c(40, 2);
}
```

```sh
clang -target arm64-apple-macos11.0 -c add.c -o add.o
ccx --target=aarch64-macos-lp64 --emit=obj use.ccx -o use.o
ccx --target=aarch64-macos-lp64 --emit=exe use.o add.o -o use
./use; echo $?
```

程序返回 42。为 x86-64 链接时，Clang 改用 `-target x86_64-apple-macos11.0`，`ccx` 改用 `--target=x86-64-macos-lp64`。

- ARM64 支持整数、指针与聚合调用，普通代码和数据节，公共符号，以及分支、页地址、GOT 和指针重定位。
- x86-64 支持常见的分支、RIP 相对地址、GOT 和 64 位指针重定位，包括 Clang 对 `__cstring` 等节内局部标签的节相对重定位。
- 调试与展开元数据被忽略。超出支持范围的链接特性会报错。

Mach-O 对象格式和重定位的细节见[对象与链接](/internals/linking/)。

## 受管堆

macOS 程序可以直接使用仓库提供的宿主分配器。`runtime.heap_hosted` 通过 libSystem 的 `realloc` 和 `free` 实现 `__ccx_heap_resize`，`runtime/heap_clear_darwin.ccx` 用 `memset` 清零没有初值的分配。这三个函数都在默认导入清单中，不需要补充导入清单。语言规则见[受管堆与借用](/reference/heap/)。

运行时模块不在发布包中，要从 ccx 源码复制到项目的 `runtime/` 目录，方法和各模块的作用见[构建清单](/tools/build-manifest/)。

```ccx title="observe.ccx"
module example.observe;

extern "C" long write(int fd, const void *bytes, unsigned long size);
extern "C" unsigned long strlen(const char *text);

static bool print(const char *text)
{
    unsigned long size = strlen(text);
    return write(1, text, size) == (long)size;
}

int main(void)
{
    weak heap int observer;
    {
        heap int values[3] = {20, 22};
        observer = values;
        heap int owner = observer;
        if (!owner || owner[0] + owner[1] + owner[2] != 42 || !print("alive\n"))
            return 1;
    }
    heap int expired = observer;
    if (observer || expired || !print("released\n"))
        return 2;
    return 0;
}
```

```text title="observe.build"
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear_darwin.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module runtime.heap_hosted runtime/heap_hosted.ccx
module example.observe observe.ccx
link runtime.heap_abi
link runtime.heap_hosted
entry example.observe
output build/observe
```

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
mkdir -p build
ccx build observe.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target"
./build/observe
```

```text
alive
released
```

程序以状态 0 退出。内层块结束时，`values` 和 `owner` 两份拥有型引用都被释放，`observer` 随之失效。改用 `x86-64-macos-lp64.target` 生成的程序在 Rosetta 中得到相同的输出。

越界访问在运行时陷入，进程被信号终止：ARM64 程序收到 `SIGTRAP`，x86-64 程序收到 `SIGILL`，shell 显示的退出状态分别为 133 和 132。

ccx 仓库的 `examples/managed_heap.ccx` 演示运行期长度的分配、可写切片、嵌套 `foreach`、弱引用和递归清理。在仓库根目录运行 `ccx build examples/managed_heap_macos.build -o build/managed-heap-example`，执行产物后每个场景输出一行 `passed`，退出状态为 0。CI 的 macOS 任务在 ARM64 和 Rosetta 的 x86-64 上运行受管堆用例，对拍原生程序与 Clang 编译的宿主 C，覆盖清理顺序、越界信号和 C 聚合 ABI。

## 自举

macOS 使用单独的构建清单 `bootstrap-macos.ccx` 自举。CI 用 kqueue 追踪三代重建，要求编译器不创建或执行其他进程，每代产物只依赖 `libSystem` 并通过 `codesign --verify`。流程见[自举](/internals/bootstrap/)。
