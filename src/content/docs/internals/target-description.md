---
title: 目标描述文件
description: 目标包的文本 DSL：数据布局、ABI、指令编码与选指规则、对象格式和平台接口的声明方式。
sources:
  - DESIGN.md#目标描述文件
  - DESIGN.md#从机器码到可执行文件
  - DESIGN.md#平台库导入清单
  - AGENTS.md#实现约束
sourceCommit: befacc2
---

目标包使用项目定义的版本化文本 DSL，由编译器内置的解析器读取。ISA、选指和合法化规则、ABI、对象重定位及平台约定都放在目标包中，通用后端通过目标包调用编码、分配和重定位原语。前端在类型检查前加载目标的数据布局，前端、后端和链接器共用同一份通过校验的 `Target`。

本页面向编译器贡献者。如何按目标 ID 选择目标、安装包中目标描述的位置，见[目标与平台](/targets/support/)。

## 目标包的组成

| 文件 | 内容 |
| --- | --- |
| `ID.target` | 目标包的主体：目标与平台、类型布局与 ABI、指令与选指规则、对象格式和重定位、平台接口。 |
| `ID.target.reloc` | Linux 目标读取外部 ELF 对象时的重定位写回规则，与 `.target` 同名放在同一目录。 |
| `*.imports` | Mach-O 和 COFF 目标的默认动态库导入清单，由 `.target` 中的 `imports.from` 引用。 |

仓库的 [`targets/`](https://github.com/ccx-lang/ccx/tree/main/targets) 目录包含全部目标包。重定位表和导入清单都按目标描述所在的目录查找。

## 声明分组

| 描述 | 内容 |
| --- | --- |
| 目标与平台 | `target` 声明目标 ID 和描述版本。`platform` 声明操作系统、架构及 ABI，供模块的 `#config` 使用。 |
| 类型布局与 ABI | `layout`、`layout.long`、`char`、`stack`、`args` 和 `result` 等声明类型大小和对齐、普通 `char` 的符号性、参数和返回值的位置。 |
| ISA 与选指 | `insn` 描述操作数约束、位字段与编码。`rule` 将发射器请求的操作名映射为一条指令或有界的指令序列。 |
| 对象与重定位 | `elf`、`macho` 或 `coff` 选择对象格式。`reloc.*` 描述自产对象使用的重定位类型。 |
| 平台接口 | `syscall` 提供 Linux 系统调用编号。`imports.from` 选择默认的动态库导入清单。 |

`wasm32-none` 目标用 `wasm;` 选择栈式后端。上表列出主要的声明，完整的声明集合以 [`src/target.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/target.ccx) 中的解析器为准。

下面是 RV64 Linux 目标包开头的实际内容：

```text title="targets/riscv64-linux-lp64.target"
target riscv64-linux-lp64 1;
endian little;
platform linux riscv64 lp64;
elf 243 0;
reloc.call 19;
reloc.call.short 17;
reloc.addr 23 24 12;
reloc.absolute 2;
stack 2 16;
layout 4 8 8;
char unsigned;
```

## 数据布局

`layout INT_ALIGN LONG_ALIGN PTR_ALIGN;` 声明三个对齐值，单位为字节。紧接其后的可选 `layout.long 4;` 将 `long` 和 `unsigned long` 设为 32 位，`long long` 仍为 64 位并按 8 字节对齐。省略该行时沿用 LP64 的 64 位 `long`。

IR 和带 CCX 布局标识的对象都记录这一位宽，已有 LP64 标识保持兼容。`x86-64-windows-llp64` 和 `wasm32-none` 都使用 `layout.long 4;`。门禁用 x86-64 ELF 测试目标执行 LLP64 前端用例，并把 CCX 和 Clang 的 Windows x64 COFF 对象对拍类型大小、对齐和字段偏移。

## 指令编码与选指规则

`insn` 定义一条指令，`rule` 把发射器请求的操作映射到指令：

```text
insn addiw 0x1b (u 5 0, u 5 0, s 12 0) { 7 5 0 0; 15 5 1 0; 20 12 2 0; }
rule add.wrap.i32.imm addiw ($0, $1, $2);
rule add.wrap.i32.reg addw ($0, $1, $2);
```

- `insn addiw` 的基底编码为 `0x1b`。括号中依次列出操作数约束：两个 5 位无符号寄存器字段和一个 12 位有符号立即数。
- 花括号中的每个编码字段有四个数，依次为目标起始位、宽度、操作数序号和源起始位。
- `rule` 把 i32 环绕加法的立即数形式映射到 `addiw`，以 `$0`、`$1` 和 `$2` 传入发射器提供的操作数。寄存器形式使用 `addw`。

例如，`addiw a0, a0, 1` 的编码字是 `0x0015051b`，输出的小端字节为 `1b 05 15 00`。

规则也可以用花括号声明指令序列，例如 macOS ARM64 目标的导入跳转桩：

```text
rule import.stub { adrp (16, $0); ldr (16, 16, $1); br (16); }
```

x86-64 目标包通过显式的指令长度和位字段表达 REX、ModR/M、SIB 和位移。以寄存器为基址的内存访问都带 SIB 字节并使用非零 mod，基址可以是任一通用寄存器，`rbp` 和 `r13` 不会落入无基址的 disp32 形式。指令编码最长 8 字节，因此带 `0x66` 前缀的半字访问使用 8 位位移，其余访问使用 32 位位移。

发射器检查操作数是否满足编码约束，并按实际指令长度计算修补位置。目标缺少所需规则时，诊断给出完整规则名和目标 ID。规则名为 IR 操作名加 `.imm` 或 `.reg` 后缀，例如从 RV64 描述中删去两条 `add.wrap.i32` 规则后编译加法：

```text
add1.ir:6:3: target has no lowering rule for operation: add.wrap.i32.reg (riscv64-linux-lp64)
```

## 复用规则与对象格式

`rules.from 目标ID;` 从目标描述所在目录读取同架构目标的指令与选指规则，当前描述继续提供自己的 ABI、平台和重定位。两个 macOS 目标、Windows x64 目标和 RV64 裸机目标都这样复用对应 Linux 目标的规则。构建缓存纳入被引用描述的摘要。

`elf`、`macho` 或 `coff` 选择对象格式。`macho` 记录 CPU 类型、子类型和部署版本，`coff` 记录 COFF 机器类型。Mach-O 和 COFF 目标用 `imports.from 文件名;` 引用同目录的默认导入清单，清单格式见[对象与链接](/internals/linking/)。

Linux 目标的 `.target.reloc` 声明外部 ELF 重定位号及写回操作：

```text title="targets/riscv64-linux-lp64.target.reloc"
relocations 1;
elf.reloc 1 abs32;
elf.reloc 2 abs64;
elf.reloc 17 rv.jal;
elf.reloc 18 rv.call;
```

## 扩展目标

现有原语能表达的新编码可以直接写进目标包。移植需要新的调用或重定位机制时，先把机制扩展为通用原语，再由描述选择，并用已有目标回归。目标描述中的约束或操作覆盖不足时，诊断应包含目标与失败位置。

回归用合成的 [`tests/targets/test-isa.target`](https://github.com/ccx-lang/ccx/blob/main/tests/targets/test-isa.target) 验证：更换寄存器编号和变长编码后，模块与文本 IR 都能生成预期的字节。新增目标或输出格式时还要加入输出一致语料，并为它指定完整原生单测和程序执行的位置，规则见[参与开发](/internals/contributing/)。
