---
title: RV64 裸机
description: 用 riscv64-none-lp64 生成固定地址的裸机 ELF，选择启动代码和内存布局，并在 QEMU virt 板上运行。
sources:
  - README.md#裸机-rv64
  - LANGUAGE.md#裸机构建
  - LANGUAGE.md#单个模块文件
  - DESIGN.md#裸机-elf
  - boards/riscv64-virt.layout
  - boards/riscv64-virt.ccx
  - tests/virt/
  - targets/riscv64-none-lp64.target
  - DESIGN.md#受管堆运行时
  - MEMORY_PRIMITIVES_DESIGN.md
  - runtime/heap_clear.ccx
  - tests/virt/managed_heap.build
sourceCommit: befacc2
---

`riscv64-none-lp64` 目标生成不依赖操作系统的 RV64 ELF 镜像。镜像按内存布局放在固定地址，可以由 QEMU 等加载器直接装入内存运行。CCX 能生成 QEMU `virt` 板的启动代码，应用只需提供 `ccx_boot` 函数。

| 项目 | 值 |
| --- | --- |
| 目标 ID | `riscv64-none-lp64` |
| `target.os`、`target.arch`、`target.abi` | `none`、`riscv64`、`lp64` |
| 指令集与数据模型 | RV64IM，LP64 |
| 输入 | CCX 模块、文本 IR、兼容的外部 ELF 对象 |

CI 为 QEMU `virt` 板生成镜像，用 QEMU 系统模式启动并检查串口输出和退出状态。

## 链接设置

生成裸机可执行文件时必须同时给出以下四项。单文件编译和对象链接用命令行选项，`ccx build` 用清单指令。只生成对象（`--emit=obj`）时不需要这些设置。

| 命令行选项 | 清单指令 | 含义 |
| --- | --- | --- |
| `--runtime=none` | `runtime none` | 不链接运行时。裸机目标只接受 `none`。 |
| `--startup=rv64.virt` 或 `--startup=none` | `startup rv64.virt` 或 `startup none` | 由 CCX 生成 `virt` 板的启动代码，或由调用者提供入口。 |
| `--entry-symbol=SYMBOL` | `entry-symbol SYMBOL` | ELF 入口符号，链接器用它的地址填写 `e_entry`。 |
| `--memory-layout=FILE` | `memory-layout FILE` | 内存布局文件。 |

缺少任何一项时报错：

```text
ccx: bare ELF requires runtime none, startup, entry-symbol and memory-layout: riscv64-none-lp64
```

## 内存布局

布局文件以 `memory 1;` 开头，随后依次声明 RAM 范围、四个段的起始地址和栈。下面是 `virt` 板的布局，使用 RAM 的前 1 MiB：

```text title="virt.layout"
# Use the first MiB of the virt RAM starting at 0x80000000.
memory 1;
ram 0x80000000 0x100000;
text 0x80000000;
rodata 0x80040000;
data 0x80080000;
bss 0x80090000;
stack 0x800f0000 0x10000;
```

| 声明 | 含义 |
| --- | --- |
| `ram BASE SIZE;` | 可用 RAM 的起点和大小。结束地址最大为 `0xffffffff`。 |
| `text ADDR;`、`rodata ADDR;`、`data ADDR;`、`bss ADDR;` | 代码、只读数据、可写数据和 BSS 的起始地址。 |
| `stack BASE SIZE;` | 为栈预留的区域。 |

- 地址和大小可以写十进制或十六进制，区域按声明顺序放置。
- 各段起始地址按 4 KiB 对齐，并满足输入节的对齐要求。栈的上下界按 ABI 对齐。
- 链接器检查各段的实际大小、范围、顺序和重叠。
- 链接器生成绝对地址符号 `__bss_start`、`__bss_end` 和 `__stack_top`。代码中可以声明 `extern "C" char __bss_start, __bss_end, __stack_top;`，取它们的地址作为边界。

布局只在链接时使用。改变布局后，缓存中的模块对象仍可复用。

## 在 QEMU virt 上运行

`startup rv64.virt` 让 CCX 在代码段生成启动桩，并把入口符号绑定到它。启动桩设置 `sp`，清零 `[__bss_start, __bss_end)`，再调用应用的 `extern "C" void ccx_boot(void)`。应用负责结束运行；`ccx_boot` 返回时，启动桩原地停驻。

下面的程序通过 `virt` 板的 UART 输出一行文字，再写 SiFive Test 设备让 QEMU 退出：

```ccx title="virt.ccx"
module example.virt;

enum { UART0 = 0x10000000, TEST_DEVICE = 0x100000 };

static void print(const char *text)
{
    volatile unsigned char *uart = (volatile unsigned char *)UART0;
    while (*text != 0) {
        while ((uart[5] & 0x20) == 0) {}
        uart[0] = (unsigned char)*text++;
    }
    while ((uart[5] & 0x40) == 0) {}
}

static void finish(unsigned status)
{
    volatile unsigned *device = (volatile unsigned *)TEST_DEVICE;
    *device = status != 0 ? (status << 16) | 0x3333 : 0x5555;
}

extern "C" void ccx_boot(void)
{
    print("hello from ccx_boot\n");
    finish(0);
}
```

```sh
ccx --target=riscv64-none-lp64 --emit=exe --runtime=none --startup=rv64.virt \
    --entry-symbol=_start --memory-layout=virt.layout virt.ccx -o virt.elf
qemu-system-riscv64 -machine virt -accel tcg -cpu rv64 -smp 1 -m 32M \
    -bios none -display none -monitor none -serial stdio \
    -device loader,file=virt.elf,cpu-num=0
```

QEMU 在串口输出 `hello from ccx_boot`，以状态 0 退出。`-bios none` 不加载固件，`loader` 设备装入 ELF 并从入口开始执行。

### 用构建清单

程序由多个模块组成时改用清单。下面的清单与上面的命令等价，`target` 是目标描述的路径，取得方法见[安装](/start/install/)：

```text title="virt.build"
target targets/riscv64-none-lp64.target
runtime none
startup rv64.virt
entry-symbol _start
memory-layout virt.layout
module example.virt virt.ccx
output virt.elf
```

```sh
ccx build virt.build
```

`ccx_boot` 是 `extern "C"` 定义，本身就是构建的根，清单不需要 `entry`。清单的其他指令见[构建清单](/tools/build-manifest/)。

ccx 仓库中有完整的板级示例：`boards/riscv64-virt.layout` 和 `boards/riscv64-virt.ccx` 提供布局和设备地址，`tests/virt/boot.build` 在其上构建测试程序。在仓库根目录运行 `ccx build tests/virt/boot.build -o rv64-virt.elf`，用上面的 QEMU 命令启动后输出 `rv64 virt: ok`。

## 受管堆

裸机程序可以使用 `heap`，由构建清单提供分配器：

- 分配器模块定义 `__ccx_heap_resize`，在第一次分配前就要可用。接口约定和一个从静态数组划分内存的分配器 `pool.ccx` 见[构建清单](/tools/build-manifest/)。
- 用 `runtime/heap_clear.ccx` 清零没有初值的分配。它按 8 字节的字写零，不依赖系统库。
- 句柄表是全局的，只能由一个线程访问。中断处理程序或其他处理器核要访问同一张表时，需要另行设计并发控制。
- 只用 `span` 借用普通数组时不调用分配器，也不需要这些运行时模块。启动代码、链接布局和设备访问继续使用静态存储、裸指针和 `volatile`。

下面的程序在 `ccx_boot` 中分配一个堆数组，通过 `span` 求和，再经 UART 报告结果。`print` 和 `finish` 与上文的示例相同。

```ccx title="heap_virt.ccx"
module example.heap_virt;

enum { UART0 = 0x10000000, TEST_DEVICE = 0x100000 };

static void print(const char *text)
{
    volatile unsigned char *uart = (volatile unsigned char *)UART0;
    while (*text != 0) {
        while ((uart[5] & 0x20) == 0) {}
        uart[0] = (unsigned char)*text++;
    }
    while ((uart[5] & 0x40) == 0) {}
}

static void finish(unsigned status)
{
    volatile unsigned *device = (volatile unsigned *)TEST_DEVICE;
    *device = status != 0 ? (status << 16) | 0x3333 : 0x5555;
}

static int sum(span const int values)
{
    int total = 0;
    foreach (value in values)
        total += value;
    return total;
}

extern "C" void ccx_boot(void)
{
    heap int values[4] = {10, 11, 12, 9};
    if (!values || sum(values) != 42) {
        print("managed heap failed\n");
        finish(1);
        return;
    }
    print("managed heap ok\n");
    finish(0);
}
```

清单登记运行时模块、分配器和程序模块，并用 `link` 把三个根纳入构建。运行时模块从 ccx 源码复制到项目的 `runtime/` 目录，方法见[构建清单](/tools/build-manifest/)。

```text title="heap-virt.build"
target targets/riscv64-none-lp64.target
runtime none
startup rv64.virt
entry-symbol _start
memory-layout virt.layout
module runtime.managed_heap runtime/managed_heap.ccx
module runtime.heap_clear runtime/heap_clear.ccx
module runtime.heap_abi runtime/heap_abi.ccx
module example.pool pool.ccx
module example.heap_virt heap_virt.ccx
link runtime.heap_abi
link example.pool
link example.heap_virt
output heap-virt.elf
```

```sh
ccx build heap-virt.build
qemu-system-riscv64 -machine virt -accel tcg -cpu rv64 -smp 1 -m 32M \
    -bios none -display none -monitor none -serial stdio \
    -device loader,file=heap-virt.elf,cpu-num=0
```

QEMU 在串口输出 `managed heap ok`，以状态 0 退出。`pool.ccx` 的 64 KiB 静态数组位于 BSS，内存布局要为它留出足够的空间，链接器会检查各段的范围。ccx 仓库的 `tests/virt/managed_heap.build` 在同一块板上运行自定义分配器夹具，CI 用 QEMU 系统模式检查它的串口输出。

## 自带入口

选择 `startup none` 时，CCX 不生成启动代码，由调用者提供入口符号，并负责建立栈和清零 BSS。CCX 源码不能直接设置栈指针，入口通常是汇编写成的外部对象：

```text title="entry.s"
    .text
    .globl _start
_start:
    la sp, __stack_top
    call app_main
1:  j 1b
```

```ccx title="app.ccx"
module example.app;

enum { UART0 = 0x10000000, TEST_DEVICE = 0x100000 };

static void print(const char *text)
{
    volatile unsigned char *uart = (volatile unsigned char *)UART0;
    while (*text != 0) {
        while ((uart[5] & 0x20) == 0) {}
        uart[0] = (unsigned char)*text++;
    }
    while ((uart[5] & 0x40) == 0) {}
}

extern "C" void app_main(void)
{
    volatile unsigned *device = (volatile unsigned *)TEST_DEVICE;
    print("hello from app_main\n");
    *device = 0x5555;
}
```

```sh
clang --target=riscv64-unknown-elf -march=rv64im -mabi=lp64 -mno-relax -c entry.s -o entry.o
ccx --target=riscv64-none-lp64 --emit=obj app.ccx -o app.o
ccx --target=riscv64-none-lp64 --emit=exe --runtime=none --startup=none \
    --entry-symbol=_start --memory-layout=virt.layout entry.o app.o -o board.elf
```

用同样的 QEMU 命令启动 `board.elf`，串口输出 `hello from app_main`。外部对象须为无 PIC 的静态 ELF 对象，可接受的重定位与 `riscv64-linux-lp64` 相同，见 [Linux](/targets/linux/)。

## 限制

- 只有 RV64 一种裸机目标，CCX 生成的启动代码只有 `rv64.virt` 一种。
- `ccx test` 的原生测试执行和覆盖率插桩要求宿主目标，不能用于裸机目标。
- CCX 不提供设备驱动或运行时，串口等设备由应用按板级地址直接访问。

ELF 程序头的生成方式见[对象与链接](/internals/linking/)。
