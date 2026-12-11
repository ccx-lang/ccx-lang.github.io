---
title: 更新记录
description: CCX 各版本的变更记录，包括尚未发布的开发版。
sources:
  - CHANGELOG.md
  - changes/
  - RELEASE.md#变更记录
sourceCommit: befacc2
---

本页按版本倒序列出 CCX 的变更。每个版本按编译器的组成部分分组，每项注明类型、PR 和合并日期，日期按 UTC 计。

| 类型 | 含义 |
| --- | --- |
| 新增 | 新的能力或选项 |
| 改进 | 已有能力的行为、性能或诊断更好 |
| 修复 | 纠正错误行为 |
| 移除 | 去掉能力或选项 |
| 不兼容 | 已接受的源码被拒绝或含义改变等不兼容的变化，定义和迁移方法见[不兼容变更与迁移](/project/breaking-changes/) |

## 开发版（未发布）

开发版是 ccx 仓库 `main` 分支的当前状态，`ccx --version` 输出 `ccx 0.2.0-dev`。以下条目汇总自 `changes/` 下尚未发布的变更片段，PR 编号和合并日期按发布工具的规则从 `main` 的合并提交取得。下一个正式版本发布时，这些条目并入该版本的小节。

#41 中“移除 `shared heap T`”一条针对的写法只在该 PR 的开发过程中短暂存在，没有进入任何发布版。从 v0.1.0 升级时，#41 唯一的源码不兼容是 `foreach` 成为保留关键字，见[不兼容变更与迁移](/project/breaking-changes/)。

### 语言

- 新增：支持 `bool` 以及具有布尔类型的 `true`、`false` 字面量。`_Bool` 仍表示同一类型，宿主 C 输出可用 C11 工具链编译。（[#28](https://github.com/ccx-lang/ccx/pull/28)，2026-12-09）
- 不兼容：`bool`、`true` 和 `false` 成为保留关键字，已有同名标识符需要改名。空指针仍可用整数零表示，将布尔值隐式或显式转换为指针会报错。（[#28](https://github.com/ccx-lang/ccx/pull/28)，2026-12-09）
- 新增：支持 `static_assert`，消息可以省略。宿主 C 输出将省略消息的断言转换为 C11 写法。（[#29](https://github.com/ccx-lang/ccx/pull/29)，2026-12-10）
- 不兼容：`_Static_assert` 已移除，断言改用 `static_assert`。已有名为 `static_assert` 的标识符需要改名。（[#29](https://github.com/ccx-lang/ccx/pull/29)，2026-12-10）
- 新增：用 `alignof(type)` 查询目标规定的类型对齐，宿主 C 输出使用 C11 写法。（[#30](https://github.com/ccx-lang/ccx/pull/30)，2026-12-10）
- 不兼容：`_Alignof` 已移除，请改用 `alignof`。已有名为 `alignof` 的标识符需要改名。（[#30](https://github.com/ccx-lang/ccx/pull/30)，2026-12-10）
- 新增：模块中的函数声明和定义支持前置的 `#attr[noreturn]`，宿主 C 输出使用 C11 写法。（[#32](https://github.com/ccx-lang/ccx/pull/32)，2026-12-10）
- 不兼容：模块源码中的 `_Noreturn` 已退役，请在完整函数声明或定义前使用 `#attr[noreturn]`。已有名为 `_Noreturn` 的标识符需要改名。（[#34](https://github.com/ccx-lang/ccx/pull/34)，2026-12-10）
- 不兼容：模块源码中的布尔类型统一使用 `bool`，旧拼写 `_Bool` 会报错。同名标识符需要改名。（[#37](https://github.com/ccx-lang/ccx/pull/37)，2026-12-10）
- 新增：用 `offsetof(type, member)` 查询成员的字节偏移，无需头文件，宿主 C 输出使用 `__builtin_offsetof`。（[#38](https://github.com/ccx-lang/ccx/pull/38)，2026-12-10）
- 不兼容：`__builtin_offsetof` 已移除，请改用 `offsetof`。已有名为 `offsetof` 或 `__builtin_offsetof` 的标识符需要改名。（[#38](https://github.com/ccx-lang/ccx/pull/38)，2026-12-10）
- 新增：提供无需头文件的 `unreachable()`，执行到时在所有目标上触发陷阱。宿主 C 输出使用 `__builtin_trap()`。（[#39](https://github.com/ccx-lang/ccx/pull/39)，2026-12-10）
- 不兼容：`unreachable` 成为保留关键字，已有同名标识符需要改名。（[#39](https://github.com/ccx-lang/ccx/pull/39)，2026-12-10）
- 新增：接入局部堆声明、拥有型引用复制与返回、弱引用观察与提升、`span` 借用和受管结构体的递归清理。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 新增：为常量长度的堆声明复用花括号初始化，直接写入初值并补零遗漏项。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 不兼容：移除 `shared heap T`，请改用 `heap T`。从具名所有者复制引用后，源变量仍然可用。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 新增：`foreach` 可以逐元素借用强堆所有者或 `span`，并可同时绑定当前下标。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 不兼容：`foreach` 成为保留关键字，已有同名标识符需要改名。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）

### 运行时

- 新增：实现受管堆的内部句柄表、空闲槽复用、代次校验和强引用计数，作为堆声明与借用的运行时基础。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 改进：无初值的堆分配批量清零，macOS 宿主版使用系统 `memset`。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 改进：优先复用低槽号，释放大量尾部槽位后收缩受管句柄表，重新分配时保留代次校验。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）

### 构建驱动

- 新增：单个模块文件可以不写清单，直接用 `ccx` 编译为可执行文件、对象或 IR，并支持覆盖率。安装脚本对 0.2.0 及以后的版本改用模块示例验证。（[#16](https://github.com/ccx-lang/ccx/pull/16)，2026-12-09）
- 改进：在非 Linux 目标导入 `target.linux` 时直接提示它只在 Linux 目标可用，单文件编译只对源码模块建议改用清单。（[#17](https://github.com/ccx-lang/ccx/pull/17)，2026-12-09）
- 改进：CCX 共用可独立测试的命令行解析模块，保留现有参数、诊断与退出状态。其他应用可使用该模块解析长短选项、短选项组合和结束标记。（[#22](https://github.com/ccx-lang/ccx/pull/22)，2026-12-09）
- 不兼容：移除 `--input=c`、按 `.c` 扩展名推断的 C 输入和清单的 `source` 指令，同时移除只服务于普通 C 翻译单元的前端规则。C 源码由 C 编译器编译后，以对象与 CCX 产物链接。（[#26](https://github.com/ccx-lang/ccx/pull/26)，2026-12-09）

### 测试框架

- 改进：原生覆盖率和 `ccx test` 的运行时改为模块源码，由模块前端编译。覆盖率映射、报告和测试结果不变。（[#17](https://github.com/ccx-lang/ccx/pull/17)，2026-12-09）
- 改进：构建驱动新增原生单元测试，覆盖单文件模块的入口、目标模块的导入诊断、生成的运行时中共享对象的存储节与链接名、运行时 IR 的源码位置、覆盖率运行时的入口签名、初值决定的存储节和 Wasm 输出检查，并固定变异得分。执行带覆盖率的 RV64 程序，核对入口实参转发和计数文件。（[#19](https://github.com/ccx-lang/ccx/pull/19)，2026-12-09）
- 改进：`check.sh` 和 `optimize.sh` 中由 CCX 编译的 C 夹具改为单文件模块，输出语料一并收录，并显式导出 Wasm 夹具的入口以保留原有正例。模糊测试的源码输入改由模块前端解析。（[#20](https://github.com/ccx-lang/ccx/pull/20)，2026-12-09）
- 改进：迁移 ABI、覆盖率、Wasm、PE 和清单夹具，并将自举示例检查改用单文件模块。Clang 对拍使用保留行列坐标的 C 视图，COFF 对拍继续验证外部 BSS 符号。（[#21](https://github.com/ccx-lang/ccx/pull/21)，2026-12-09）
- 改进：回归脚本内联的 C 片段改为单文件模块，保留跨对象 BSS、ELF 与 Wasm 的同名符号隔离，以及暂定定义和初值合并的回归。裸机对象链接和清单构建继续对拍加载段和符号属性。门禁的结构体布局对拍和覆盖率注解用例改为模块。依赖 C 翻译单元语义的用例留待移除 C 输入时处理。（[#24](https://github.com/ccx-lang/ccx/pull/24)，2026-12-09）

### 开发流程

- 改进：AGENTS.md 新增契约与回归防护规则：先明确要保留的契约，修复范围跟随问题范围，拆分阶段时检查借用数据的寿命，用能检出旧错误的测试验收。（[#19](https://github.com/ccx-lang/ccx/pull/19)，2026-12-09）
- 修复：LLVM 行和分支覆盖率排除测试模块生成的 C 视图，保留字节运行时源码的覆盖记录。（[#23](https://github.com/ccx-lang/ccx/pull/23)，2026-12-09）
- 改进：统一 Git 提交和 PR 标题的类型与模块范围格式，记录新增架构层时登记范围的规则，以及类型和范围标签的用法。（[#25](https://github.com/ccx-lang/ccx/pull/25)，2026-12-09）
- 改进：按用途整理测试夹具和工具单测，更新构建、门禁和自举语料的路径与发现规则。（[#27](https://github.com/ccx-lang/ccx/pull/27)，2026-12-09）
- 改进：AGENTS.md 明确要求 PR 正文使用英文，变更片段仍用中文。（[#35](https://github.com/ccx-lang/ccx/pull/35)，2026-12-10）
- 修复：macOS x86-64 Intel 自举任务改用 LLVM 官方发布的 20.1.7 x86-64 二进制包，避免 Homebrew 缺少 Intel 预编译包时从源码编译 LLVM 而超时。（[#36](https://github.com/ccx-lang/ccx/pull/36)，2026-12-10）
- 新增：从验证后的 IR 生成受管模块的宿主 C，保留清理顺序、边界检查与 C ABI 调用。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）
- 新增：提供可运行的受管堆示例和 macOS 分配、遍历与句柄解析性能基准。（[#41](https://github.com/ccx-lang/ccx/pull/41)，2026-12-11）

### 文档

- 改进：更新语言演进计划中的函数属性位置、返回值使用和未使用绑定规则。（[#31](https://github.com/ccx-lang/ccx/pull/31)，2026-12-10）
- 改进：在项目首页和发布包的 README 中显示 CCX 标志。（[#33](https://github.com/ccx-lang/ccx/pull/33)，2026-12-10）

## v0.1.0（2026-12-08）

CCX 的首个正式版本。CCX 是可自举的编译器，接受带模块和结构体方法的 C 子集及文本 IR，按目标直接生成机器码或 WebAssembly，并用内置链接器生成可执行产物。此前已有的能力包括：

- 输出 Linux RV64、AArch64、x86-64 静态 ELF，macOS ARM64、x86-64 Mach-O，Windows x64 COFF 对象和 PE32+ 命令行程序，RV64 裸机 ELF 和 WebAssembly Core 1.0 模块。
- 语言提供模块、`impl` 结构体方法和 `#config` 目标配置。C 与文本 IR 共用验证器和后端，`-O1` 提供 SSA 常量传播、死代码清理和局部标量提升。
- 内置链接器可以链接 Clang 生成的 ELF 和 Mach-O 对象。
- 三个 Linux 目标和两个 macOS 目标都能从种子连续重建三代，Stage 2 与 Stage 3 字节一致。
- 模块构建按接口摘要缓存已解析的接口和对象。
- `ccx test` 运行 `#test` 原生单测和 `#mutate` IR 变异测试，`--coverage-map` 生成原生行和分支覆盖率。

本版本起提供 Linux x86-64、AArch64、RV64 和 macOS ARM64、x86-64 的发布包，包内附带全部目标描述，可用 `install.sh` 安装。下列条目中，#10 的三条"修复"是发布机制开发期间、首次发布之前已经修正的问题，使用者不会遇到。#13 的"修复"针对 0.1.0-rc.1 发布时公开 Release 的步骤。

### 构建驱动

- 新增：编译器提供 `ccx --version`，并按安装位置查找交叉编译所需的目标描述。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 新增：发布工作流从通过自举验证的 Stage 3 生成五个平台的包，附带构建记录和校验和。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 新增：安装脚本支持指定发布版本和安装前缀，验证新版本后原子切换命令链接并保留上一版本。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 修复：同版本修复在独立目录完成，安装中断后可直接重试，补发旧版时保留默认安装版本。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 修复：发布工作流使用创建草稿时返回的 Release，不再因 Release 列表稍后才出现新草稿而在公开前失败。（[#13](https://github.com/ccx-lang/ccx/pull/13)，2026-12-08）

### 开发流程

- 新增：PR 通过变更片段记录用户可见的改动，发布时自动关联 PR 和合并日期。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 修复：变更记录门禁保留已合并片段，并在正式发布时核对汇总内容。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）
- 修复：发布准备和发布 PR 会拒绝重用已有 tag 的版本，保留待汇总到下一版本的变更片段。（[#10](https://github.com/ccx-lang/ccx/pull/10)，2026-12-08）

### 文档

- 改进：发布规则整理为 `RELEASE.md`，补充维护者的发布步骤和仓库的发布保护设置。（[#11](https://github.com/ccx-lang/ccx/pull/11)，2026-12-08）
- 新增：新增 `LANGUAGE_PLAN.md`，记录语言的发展方向，以及对齐 C23、收紧编译期检查和引入 `span` 的分阶段计划。（[#14](https://github.com/ccx-lang/ccx/pull/14)，2026-12-08）
