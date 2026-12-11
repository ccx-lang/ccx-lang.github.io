---
title: 架构与数据流
description: CCX 编译器的组件与数据流，结构体方法的降低方式、IR 契约和模块构建的设计。
sources:
  - DESIGN.md#数据流
  - DESIGN.md#结构体成员函数
  - DESIGN.md#ir-契约
  - DESIGN.md#编译与验收
  - DESIGN.md#零依赖与自举
  - DESIGN.md#模块构建
  - DESIGN.md#模块中的-impl-块
  - EVOLUTION.md#依赖分析与构建性能
  - DESIGN.md#ir-内存与调用示例
  - DESIGN.md#受管堆运行时
  - DESIGN.md#开发门禁
sourceCommit: befacc2
---

CCX 接受 CCX 模块和文本 IR，不编译 C 源码。C 源码由 C 编译器编译，生成的对象可与 CCX 产物链接。模块源码经前端生成 IR，与文本 IR 共用验证器、优化层和后端。后端读取目标包，直接编码机器码、生成对象，再用内置链接器生成可执行文件。

本页面向编译器贡献者，命令在 ccx 仓库根目录运行，`./ccx` 是 `make` 构建的宿主版。

## 数据流

1. 前端解析 CCX 模块，完成类型检查，生成带类型的 IR。文本 IR 直接读入。
2. 两种来源的 IR 进入同一个验证器。
3. 优化层按所选策略变换 IR，产物再次验证。
4. 后端布局栈帧，按 ABI 降低调用和返回，用目标包规则选指。
5. 编码器写出机器码字节和修补项，组成 ELF、Mach-O 或 Windows COFF 对象。`wasm32-none` 目标改用栈式后端，见[对象与链接](/internals/linking/)。
6. 内置链接器解析符号、应用重定位，写出静态 ELF、Mach-O 或 PE32+ 可执行文件。

目标描述包贯穿整条链路：前端用它的数据布局确定类型大小，选指和编码用它的指令规则，链接器用它的对象格式和重定位约定。格式见[目标描述文件](/internals/target-description/)。

| 组件 | 职责 |
| --- | --- |
| 前端 | 处理模块导入、C 风格的声明、类型检查、初始化和常量表达式。根据目标数据布局确定类型大小、对齐和字段偏移，把方法调用降低为普通函数调用，把受管堆操作降低为运行时调用和清理边。 |
| IR | 带类型的控制流图。临时值使用 SSA，局部可变对象以栈槽及显式读写表达。支持全局对象、符号地址、直接与间接调用。 |
| 优化层 | 在验证后按策略变换 IR，输出交给同一后端。见 [IR 优化](/internals/optimization/)。 |
| 后端 | 分配栈槽，按 ABI 降低调用和返回，用目标包规则选指并编码为字节与重定位。 |
| 对象与链接 | 读写 ELF64、Mach-O 和 COFF。布局节、解析符号、应用重定位，写出 Linux 静态 ELF、带系统库导入和签名的 Mach-O，或 PE32+ 程序。 |
| 运行时 | 提供启动代码、文件和内存操作。Linux 使用系统调用，macOS 通过系统库实现宿主接口。受管堆运行时是由程序清单选择的 CCX 模块，见[受管堆运行时](/internals/managed-heap/)。 |

主要实现所在的文件：

| 文件 | 内容 |
| --- | --- |
| [`src/build.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/build.ccx) | 构建驱动：清单、模块遍历、缓存和统计 |
| [`src/c.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/c.ccx) | 前端的语义分析与 IR 生成 |
| [`src/ir.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/ir.ccx)、[`src/ir_write.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/ir_write.ccx) | IR 验证、后处理调度、文本输出和受管模块的宿主 C 输出 |
| [`src/optimize.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/optimize.ccx) | IR 优化 |
| [`src/code.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/code.ccx) | 机器码发射 |
| [`src/target.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/target.ccx) | 目标描述解析与摘要 |
| [`src/macho.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/macho.ccx)、[`src/pe.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/pe.ccx)、[`src/wasm.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/wasm.ccx) | Mach-O 后端、PE 链接器、Wasm 后端与链接器 |
| [`src/cli.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/cli.ccx) | CCX 的命令行规则 |
| [`src/types.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/types.ccx) | 共享类型和容量定义 |

## 结构体成员函数

前端按静态结构体类型查找方法。点调用计算对象地址，箭头调用直接使用指针，并把该值作为普通 IR 函数调用的首个实参。方法的源码写法见[结构体与方法](/guide/structs-and-methods/)和[函数](/reference/functions/)。

接收者只求值一次。函数返回的结构体本身就是新分配的临时对象。结构体类型的 `?:`、赋值和逗号结果仍指向原对象的存储，前端会在成员访问或方法调用前把它复制到新的栈槽。整体复制、按值传参和返回时直接读取原对象。

方法按所属结构体的类型身份与方法名生成稳定符号。类型身份带所属模块，例如 `example.counter` 模块中 `Counter::add` 的符号为 `__ccx_m_34_ccx.module.example.counter.Counter_3_add`，其中的数字是后面名称的字节长度。Mach-O 对象在此基础上加上平台的下划线前缀。跨对象调用保留 ABI 形状信息，用于核对签名和接收者布局。数据字段参与布局，方法只登记在成员表中，不占对象空间。

## IR 契约

每个 IR 模块记录 IR 版本、目标和数据布局标识。文本 IR 可直接输入，也可由模块前端输出，两者用同一验证器检查 SSA 支配、块终结、类型、对齐、调用签名及符号引用。目标布局影响过的模块只能交给匹配的目标布局。更换 ABI 时，要从模块源码等尚未固定布局的输入重新降级。

```text title="add1.ir"
ir 1
target riscv64-linux-lp64

func @add1(%value: i32) -> i32 {
entry:
  %sum = add.wrap.i32 %value, 1
  ret %sum
}
```

```sh
./ccx --input=ir --emit=obj add1.ir -o add1.o
```

IR 记法的约定：

- 整数类型采用固定宽度，符号性由比较、除法、右移和扩展操作表达。
- 指针偏移以字节为单位，读写显式记录类型、对齐与 volatile 属性。
- ABI 降低负责寄存器实参、栈实参和隐藏返回指针。
- 基础指令包括整数运算与转换、对象地址与字节偏移、内存读写、基本块分支和调用。陷阱、环绕和有符号操作由具体 IR 指令定义。
- 合流值用块参数表示。块边实参的数目与类型须匹配目标块的参数。发射器先暂存该边的全部实参，再填充目标块参数的槽位，保留并行复制语义。
- 聚合值保留布局供 ABI 分类，用内存槽与定长复制承载。

```text title="pick.ir"
ir 1
target riscv64-linux-lp64

func @pick(%flag: i32) -> i32 {
entry:
  cbr i32 %flag, yes, no
yes:
  br join(1)
no:
  br join(2)
join(%result: i32):
  ret %result
}
```

当前后端为每个值分配栈槽，用目标描述中给出的临时寄存器执行发射规则。寄存器分配列在[路线图](/project/roadmap/)的后端优化中。文本 IR 的完整写法见[文本 IR](/tools/ir/)。

当前容量上限：

| 项目 | 上限 |
| --- | --- |
| 每个 IR 模块的函数 | 1280 |
| 每个 IR 模块的全局对象 | 4096 |
| 每个函数的 SSA 值 | 4096 |
| 每个函数的基本块 | 256 |
| 每个函数的操作 | 4096 |
| 自动对象 | 64 KiB |
| 机器码区 | 4 MiB |
| 重定位修补项 | 524288 |

容量定义在 [`src/types.ccx`](https://github.com/ccx-lang/ccx/blob/main/src/types.ccx)。

## 模块构建

`ccx build` 读取构建清单，在进程内编译各模块并链接内存中的对象。清单用 `module 名称 源码路径` 登记模块，用 `entry 模块名称` 选择提供 `main` 的模块，用 `link` 把入口没有导入的模块纳入构建。清单写法见[构建清单](/tools/build-manifest/)。

驱动从 `entry` 和 `link` 指定的根遍历模块，清单省略这两项时以登记的模块为根。每个可达模块读入一次：先扫描开头的模块声明和导入，求值 `#config`，只沿启用的导入边检测循环，再从扫描结束的位置继续解析。多个导入方复用同一份内存中的导出声明和类型。可执行构建按依赖顺序为含定义的模块生成各自的对象，交给内置链接器。`ccx build MANIFEST --emit=obj` 把可达模块写成单个对象。

模块可用 `extern "C"` 声明或定义使用 C 链接名称的函数和对象。这个绑定在声明它的模块内可见，用于与 C 编译器生成的对象及目标包提供的系统调用入口共用符号。声明接口可用 `export extern "C"` 公开某个绑定。

目标包的 `platform OS ARCH ABI;` 供模块导入前的 `#config[条件]` 读取，`syscall NAME NUMBER;` 通过 `target.linux` 模块导出编译期常量。`target.layout` 模块导出 `CHAR_BIT`、`CHAR_MIN` 和 `CHAR_MAX`。用法见[目标配置](/reference/config/)。

### 接口与对象缓存

`--cache-dir=DIR` 在同一条记录中保存已解析的模块接口和目标对象。缓存键包含：

- 缓存格式版本和编译器可执行文件；
- 编译所需的目标描述和优化策略；
- 模块源码和入口选择；
- 已启用的直接导入的接口摘要。

接口摘要覆盖导出的名称、链接符号、公开类型布局、调用签名和编译期常量。它随可观察的接口变化而变化，对私有函数体的改动保持稳定。缓存条目同时保存源码中定义的引用关系，驱动在重用对象前按当前入口和显式导出列表检查私有定义的可达性。引用关系不计入公开接口摘要，因此改动私有调用关系时导入方仍可复用。

失效按以下规则传播：

| 改动 | 处理 |
| --- | --- |
| 无改动 | 复用接口和对象，不分析函数体，不生成对象 |
| 私有实现 | 只重新分析并生成改动模块的对象，再重新链接 |
| 公开接口 | 重新检查直接导入方。导入方自己的接口摘要不变时，更下游的对象仍可复用 |
| 目标配置 | 重新确定启用的导入边，使用匹配目标配置的产物 |

记录通过 SHA-256 校验，缺失、损坏或不兼容时从源码重建。多个构建可向同一目录原子发布各自的记录，单条记录发布失败不影响构建。缓存命中和未命中按同一确定顺序链接，相同输入的产物字节一致。Mach-O 和 COFF 每次链接都读取当前的库导入清单。`--stats=FILE` 记录分阶段的纳秒耗时、扫描和分析的模块数，以及对象的生成和复用情况。

引入缓存时用 `5e4b4f8` 的静态种子和编译器自身的模块清单在 AArch64 Linux 上实测，三次试验的中位数为冷构建约 9.4 秒，无改动重建约 0.58 秒，私有实现变更约 1.3 秒，各场景产物与无缓存构建逐字节一致。记录见 [EVOLUTION.md](https://github.com/ccx-lang/ccx/blob/main/EVOLUTION.md#构建性能实测)。

### 模块中的 `impl` 块

公开方法的签名进入所属模块的接口摘要。结构体布局公开时，前端递归公开按值包含的记录，并同时更新已登记方法的链接可见性，因此导出声明与 `impl` 块的先后顺序不影响结果。接口快照在模块分析结束后写出，缓存记录的是最终的布局和可见性。

只改动方法体时，导入方可复用接口缓存。改动公开签名会重新检查直接导入方。`--emit=host-c` 把 `impl` 中的方法降为普通 C 函数，接收者作为第一个参数。这条投影要求方法签名引用的类型在签名之外定义。

### 受管模块的宿主 C 投影

可达模块使用受管类型或 `foreach` 时，`--emit=host-c` 改为从验证后的 IR 生成一个包含已选模块的 C 编译单元，不再按源码做文本投影。标签和块参数传递沿用 IR 控制流，所有权转交、逆序清理和越界陷入使用前端已生成的操作。CCX 模块内的聚合参数通过独立副本传递，普通 C ABI 聚合由宿主编译器按目标的大小和对齐分类。生成的 `#line` 保留操作的源码位置。macOS 回归用 Clang 编译投影，执行普通 C 对象互操作及正反例。详见[受管堆运行时](/internals/managed-heap/)。

## 产物写出

命令行和 `ccx build` 的每个输出先写入同一目录下的临时文件，设置最终权限后改名替换目标路径。可执行文件的权限为 0755，其他输出为 0666 去掉当前 umask，模块缓存记录为 0600。任何一步失败都会删除临时文件，原有输出保持不变。替换后的产物是新文件，macOS 按文件缓存代码签名，因此运行过的旧可执行文件不会让新产物在启动时被系统终止。

写入任何输出之前，驱动比较各输出路径与输入及其他输出。比较使用词法规范化后的路径，不读取设备号和 inode，经符号链接、硬链接或大小写不敏感文件系统指向同一文件的路径不会被识别。
