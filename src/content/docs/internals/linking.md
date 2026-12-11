---
title: 对象与链接
description: CCX 的对象格式、重定位和内置链接器设计，覆盖 Linux ELF、Mach-O、Windows COFF/PE、裸机 ELF 和 WebAssembly。
sources:
  - DESIGN.md#从机器码到可执行文件
  - DESIGN.md#裸机-elf
  - DESIGN.md#webassembly
  - DESIGN.md#平台库导入清单
  - DESIGN.md#windows-x64-coff
  - DESIGN.md#零依赖与自举
  - FREESTANDING_WASM_PLAN.md
  - MACOS_PLAN.md
sourceCommit: befacc2
---

CCX 不依赖外部汇编器和链接器。编码器直接写出机器码，内置链接器把 CCX 对象和兼容的外部对象链接为可执行文件。本页说明对象格式、重定位和链接器的设计。各平台的使用步骤见[Linux](/targets/linux/)、[macOS](/targets/macos/)、[Windows](/targets/windows/)、[裸机](/targets/bare-metal/)、[WebAssembly](/targets/wasm/)和[平台库导入](/targets/import-libraries/)。

## 从机器码到可执行文件

已知的指令操作数由编码器直接写入字节，本地分支在布局后修补。尚未绑定的符号由对象的重定位表达，链接时校验位置、范围和对齐。

内置链接器处理全局和局部符号、未定义与重复定义，以及代码、只读数据、可写数据和 BSS。符号与节使用稳定的排序，同一输入的产物字节一致，这也是自举固定点的前提。

Linux 的 `_start` 由内置链接器生成，从初始栈读取入口参数，调用 `main` 并退出。各目标的启动代码和系统调用入口由同一个编码器读取目标描述中的指令序列生成。

## Linux 静态 ELF

三个 Linux 目标共用同一种静态可执行文件布局，不需要目标包参数：

- 从 `0x10000` 装载。代码和只读数据组成文件偏移为 0 的只读段。
- 可写段的文件偏移按 4 KiB 对齐，只含 BSS 时也从页边界开始。
- 可写段的地址移到只读段之后的下一个 64 KiB 页，并与文件偏移保持 64 KiB 同余。
- 两个 `PT_LOAD` 的 `p_align` 均为 `0x10000`。

因此同一产物可在 4 KiB、16 KiB 和 64 KiB 页的内核上映射，代码页与可写页互不重叠，文件偏移和大小也不随之增加。符号值、节地址、CCX 与外部对象的重定位均使用移位后的地址。

### 重定位

- RV64 目标包用 `auipc` 和 `jalr` 编码直接调用，链接器按规则拆分 PC 相对偏移。旧对象的 `R_RISCV_JAL` 调用仍按原范围链接。全局地址使用 `R_RISCV_PCREL_HI20` 和 `R_RISCV_PCREL_LO12_I`，链接器校验配对锚点。
- AArch64 目标使用页地址与页内偏移。
- x86-64 目标使用 PC 相对位移及其加数。

### 外部 ELF 对象

三个 Linux 目标可链接 Clang 生成的小端 ELF64 `ET_REL` 对象。支持强符号、代码和普通数据节、BSS、函数指针与节内地址。每个目标包的 `.target.reloc` 声明外部重定位号及写回操作，见[目标描述文件](/internals/target-description/)。

CCX 对象仍保留目标和 C ABI 签名检查。普通 ELF 符号表没有函数签名，外部对象只按符号名与调用约定匹配。支持范围限于不含 PIC、TLS、弱符号、公共符号或 COMDAT 的静态对象，调试与常规展开元数据不参与静态链接。静态库归档 `.a` 按后续具体用例安排。

## Mach-O

macOS 的两个目标生成依赖系统 `dyld` 和 `libSystem` 的 Mach-O。单文件模块、文本 IR 和模块清单都可以写出 `MH_OBJECT` 对象，也可以由内置链接器直接生成签名的 `MH_EXECUTE`。

对象记录编译配置和共享规则的摘要，链接时校验兼容性。内置链接器解析跨对象函数、全局数据、BSS 和带加数的指针重定位，并从库导入清单解析动态导入：生成调用桩、装载时绑定与重定位，写入确定性的 UUID 和 SHA-256 ad hoc 签名。实现在 [`src/macho.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/macho.ccx)。

ARM64 链接入口接受适用的外部 `MH_OBJECT`，可混合 Clang 与 CCX 对象。支持同目标版本下的整数、指针与聚合调用，普通代码和数据节，公共符号，以及分支、页地址、GOT 和指针重定位。基础链接路径忽略调试与展开元数据，并诊断超出支持范围的链接特性。

macOS x86-64 目标复用 Linux x86-64 的指令与 System V 整数调用规则，声明 Darwin 对象格式、RIP 相对重定位和 libSystem 导入。内置链接支持 x86-64 Clang 对象的常见分支、RIP 相对地址、GOT 和 64 位指针重定位。

x86-64 Clang 用节相对重定位（`r_extern=0`）引用 `__cstring` 等节内的局部标签。两种架构的节相对重定位共用每个输出节的一个锚点，加数记录目标在合并后输出节中的偏移，因此不占用链接符号表。GOT 重定位必须引用符号。

Darwin 的紧凑栈参数、窄整数传参宽度等 ABI 细节见 [DESIGN.md](https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#平台库导入清单)。Mach-O 的对象和 ABI 回归对拍 Apple `ld` 和 Clang `-O0`、`-O2`，CCX 与 Clang 对象互为调用方和被调用方。

## 平台库导入清单

Mach-O 和 COFF 目标用 `imports.from 文件名;` 引用同目录的默认导入清单。两个 macOS 目标共享 libSystem 清单。Windows 的默认 KERNEL32 清单包含启动代码需要的 `ExitProcess` 及现有运行时 API，用到 `IsWindow` 的测试另外选择 USER32 清单。

```text title="tests/targets/user32.imports"
imports 1;
dll "USER32.dll";
symbol IsWindow;
```

```text title="targets/libsystem.imports（开头）"
imports 1;
macho "/usr/lib/libSystem.B.dylib";
symbol atexit;
```

- 每份清单声明一个库及至少一个符号。Mach-O 用 `macho` 指定装载名，单个可执行文件当前只支持一个 Mach-O 动态库。PE 可以链接多个 DLL。
- 目标的默认库先读取，随后按命令行或构建清单的登记顺序读取附加库。发现重复符号时报出声明位置和符号。
- Mach-O 覆盖率保留对 libSystem 的直接绑定。
- 旧目标可继续使用内联的 `libsystem 符号;` 或 `dll DLL名 符号;`。

Mach-O 的对象兼容摘要，以及 Mach-O 和 COFF 的对象缓存键，都排除导入声明。只修改库清单时，可以用缓存的对象重新链接。旧 CCX 生成的 Mach-O 对象仍可用与其摘要一致的旧目标描述链接，两代对象的目标和 ABI 校验均生效。迁移到新配置时，可用旧描述建过渡种子，再用它读取新配置重建。

## Windows x64 COFF 与 PE

Windows x64 目标使用 LLP64，复用 x86-64 的指令和选指规则，以 `abi.win64;` 选择整数、指针和聚合调用规则：

- 前四个参数位置使用 `RCX`、`RDX`、`R8`、`R9`，调用者为它们预留 32 字节栈空间。
- 1、2、4、8 字节的聚合按标量传递，其余聚合通过 16 字节对齐的调用者副本传址。
- 间接返回占用第一个参数位置。
- 大栈帧逐页探测。

### COFF 对象

COFF 输出包含 `REL32` 调用和地址引用、带加数的 `ADDR64` 数据引用、链接器用于栈展开表的 `ADDR32NB`，以及标准 COFF 符号和字符串表。对象包含供 Windows 展开栈使用的 `.pdata` 和 `.xdata`。回归脚本 `tests/coff.sh` 可通过 `LLD_LINK` 指定 `lld-link`，用独立链接器对拍 CCX 与 Clang 的 COFF 对象，并用 Clang `ms_abi` 在 Linux x86-64 上执行双方的调用路径。

### PE32+ 链接

`--emit=exe` 支持单文件模块、文本 IR、COFF 对象和模块清单。控制台入口为 `int main(void)`，入口桩调用 `main`，再把返回值交给 KERNEL32 的 `ExitProcess`。

- 链接器通过目标默认的和显式选择的库导入清单，按名称解析 Windows 函数。
- 指向导入函数的普通引用走间接跳转桩，Clang 的 `__imp_` 引用直接绑定到 IAT。
- 导入表按 DLL 分组写出。`ADDR64` 生成 `DIR64` 基址重定位。
- `.pdata` 按函数起始 RVA 排序，使 Windows 能找到对应的 `.xdata`。

内置链接器接收包含普通代码、数据、BSS 和展开记录的 AMD64 COFF 对象，支持强符号及 `REL32`、`REL32_1` 至 `REL32_5`、`ADDR64` 和 `ADDR32NB` 重定位。同一输出节内按带 `$` 的输入节名排序，同名按输入顺序合并。链接时丢弃 CodeView 和 DWARF 调试节。COMDAT 节当前报出独立诊断，COMDAT 选择、TLS、弱符号和归档留待后续扩展。实现在 [`src/pe.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/pe.ccx)。

COFF 和 PE 的原生变异门禁要求全套至少 81% 检出率且所有变异体都到达，PE 映像布局和写出函数另设 95% 门槛。已核实的等价存活项在门禁中逐条匹配，其余稳定的存活项按源位置和算子登记为待分类基线。

## 裸机 ELF

`riscv64-none-lp64` 使用 RV64IM 和 LP64，把 CCX 模块、文本 IR 及兼容的外部 ELF 对象链接为固定地址镜像。裸机构建选择 `runtime none`，并通过 `entry-symbol` 指定一个全局文本函数，链接器用它的地址填写 `e_entry`。选择 `startup none` 时，调用者提供入口代码并负责建立栈。编译可重定位对象时只需要目标描述。

### 内存布局文件

布局文件以 `memory 1;` 开头，随后依次声明 `ram BASE SIZE;`、`text ADDR;`、`rodata ADDR;`、`data ADDR;`、`bss ADDR;` 和 `stack BASE SIZE;`。地址和大小可写十进制或十六进制。

```text title="tests/targets/bare_elf.layout"
memory 1;
ram 0x80000000 0x100000;
text 0x80000000;
rodata 0x80040000;
data 0x80080000;
bss 0x80090000;
stack 0x800f0000 0x10000;
```

- RAM 的结束地址最大为 `0xffffffff`。区域按声明顺序放置。
- 各段首地址按 4 KiB 对齐并满足输入节的对齐要求，栈的上下界按目标 ABI 对齐。
- 链接器校验实际大小、范围、顺序及重叠。

非空段分别生成 RX、R、RW、RW 的 `PT_LOAD`。每段的物理地址与虚拟地址相同，文件偏移和段地址满足模对齐。BSS 的文件大小为零，栈只在布局中预留。链接器生成绝对地址符号 `__bss_start`、`__bss_end` 和 `__stack_top`，可用于代码和静态指针重定位。布局只参与链接，改变布局时可以重用缓存中的模块对象。裸机链接支持同目标下已有的 ELF 重定位范围。

### `rv64.virt` 启动桩

`startup rv64.virt` 用现有编码器在文本段生成启动桩，并将 `entry-symbol` 绑定到启动桩。启动桩设置 `sp`，按字节清零 `[__bss_start, __bss_end)`，再按 LP64 调用约定调用全局的 `void ccx_boot(void)`。它用同一套代码重定位解析栈、BSS 和调用目标。应用负责结束运行，`ccx_boot` 返回时启动桩原地停驻。

仓库的 `virt` 布局选用 RAM 的前 1 MiB，测试运行时使用板级模块给出的串口和 SiFive Test 设备地址。QEMU 系统模拟的验收记录见 [FREESTANDING_WASM_PLAN.md](https://github.com/ccx-lang/ccx/blob/main/FREESTANDING_WASM_PLAN.md#rv64-virt-启动验收记录)。

## WebAssembly

`wasm32-none` 目标包用 `wasm;` 选择栈式后端，使用 ILP32 布局。目标布局标识的第 26 位表示 32 位指针，它参与 IR 验证、C ABI 摘要和接口缓存键。LP64 和 LLP64 的布局标识沿用既有值。文本 IR 中的 `ptr` 在本目标映射为 Wasm `i32`，静态指针重定位的写入宽度按布局标识判定。实现在 [`src/wasm.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/wasm.ccx)。

### 代码生成

- 每个 IR SSA 值对应一个 Wasm 局部变量。
- 函数用结构化的 `loop` 和 `if` 按块编号调度，改写块参数前先保存边上的全部实参。分派逐个比较当前块编号，最坏情况下每条边付出与该函数基本块数成正比的开销。
- 前端生成的可提升栈槽在 `-O0` 下也会转为 SSA 值。
- 需要地址的栈槽由函数序言在本次调用的线性内存栈帧内分配。每个函数在正常返回时恢复私有栈指针。栈空间用尽会触发 trap。使用栈帧时若发生 trap，应重新实例化模块再调用。

### 线性内存

- 可执行模块按需生成固定页数的线性内存。
- 静态区从地址 16 开始，按全局对象的对齐分配，最多使用前 32 MiB。
- 二进制模块本身受 4 MiB 的 `MAX_CODE` 上限约束，其中包含代码、初始化数据及各节的开销。
- 活跃数据段包含初值和重定位后的 32 位指针，可以省略不涉及重定位的尾部零字节。BSS 由实例化时清零的内存提供。
- 需要栈帧时，在静态区上方保留 1 MiB 栈。
- 整数和指针的读写使用 Wasm 内存指令，越过线性内存边界时由引擎触发 trap。宿主可通过显式的 `@memory` 导出访问线性内存。

### 对象与链接

Wasm 对象以带目标和布局标识的文本 IR 1 保存。构建驱动按模块缓存对象和接口，对象文件和 Wasm 缓存条目的上限都是 64 MiB，条目大小包含接口和校验数据。

链接器验证每个对象，按输入顺序合并符号，区分不同对象的私有符号，再为定义分配函数索引和数据地址。

- 只为显式的宿主导出保留私有函数的改名映射，导出列表变化时可以复用原对象。
- 函数签名核对返回类型、参数和可用的 ABI 摘要，全局声明核对大小、对齐和只读属性。
- 链接时检查重复定义、使用处的缺失符号和重定位范围。

最终输出是标准的 [WebAssembly Core 1.0](https://www.w3.org/TR/wasm-core-1/) 模块，不含宿主导入和自动入口。
