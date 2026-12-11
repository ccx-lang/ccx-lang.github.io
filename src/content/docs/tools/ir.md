---
title: 文本 IR
description: 直接编写 CCX 文本 IR：文件结构、类型、全局数据、函数、块与指令、验证规则，以及如何编译成对象或可执行文件。
sources:
  - src/ir.ccx
  - src/ir_write.ccx
  - src/parse.ccx
  - src/main.ccx
  - src/types.ccx
  - DESIGN.md#ir-契约
  - DESIGN.md#ir-内存与调用示例
  - DESIGN.md#编译与验收
  - DESIGN.md#受管堆运行时
sourceCommit: befacc2
---

文本 IR 是 CCX 编译器内部使用的带类型控制流图的文本形式。模块前端生成的 IR 和手写的 IR 进入同一个验证器，再交给同一个优化层和后端。手写 IR 可以直接编译成对象或可执行文件，也可以和模块、C 编译器生成的对象链接。

```text title="add.ir"
ir 1
target aarch64-macos-lp64

func @add1(%value: i32) -> i32 {
entry:
  %sum = add.wrap.i32 %value, 1
  ret %sum
}

func @main() -> i32 {
entry:
  %r = call i32 @add1(41)
  ret %r
}
```

```sh
ccx --emit=exe add.ir -o add
./add; echo $?    # 42
```

## 编译 IR

文件名不以 `.ccx`、`.o`、`.obj` 或 `.c` 结尾的输入按文本 IR 读取，其他文件名用 `--input=ir` 指定。一次只能编译一个 IR 文件。

| 命令 | 输出 |
| --- | --- |
| `ccx --emit=obj prog.ir -o prog.o` | 目标格式的对象。`--emit` 省略时默认为 `obj` |
| `ccx --emit=exe prog.ir -o prog` | 可执行文件 |
| `ccx --emit=ir prog.ir -o out.ir` | 经过验证的 IR。加 `-O1` 时写出优化后的 IR |
| `ccx --emit=bin prog.ir -o prog.bin` | 只含机器码区的原始字节，不能包含全局对象和外部符号 |

目标取自 IR 的 `target` 行，不需要 `--target`。给出 `--target=ID` 时须与 `target` 行相同。给出 `--target-file=FILE` 时，该描述须是 `target` 行指定的目标。`-O1` 对 IR 输入同样有效。全部选项见 [ccx 命令行](/tools/cli/)。

要为另一个目标生成产物，修改 `target` 行。IR 本身不随目标转换。

```sh
sed 's/^target .*/target x86-64-linux-lp64/' add.ir > add-x86-64.ir
ccx --emit=exe add-x86-64.ir -o add-x86-64
```

查看模块前端生成的 IR 是学习写法的直接办法：

```sh
ccx --target=aarch64-macos-lp64 --emit=ir hello.ccx -o hello.ir
```

## 词法

- 空白分隔记号。`#` 或 `//` 到行尾是注释。
- 名称以字母或下划线开头，后续可包含字母、数字、`_`、`.` 和 `-`，例如 `add.wrap.i32` 和 `ccx.module.app.util.square`。名称至多 79 字节。
- 函数和全局对象写成 `@名称`，SSA 值和参数写成 `%名称`，块标签直接写名称。
- 整数可写十进制或 `0x` 开头的十六进制，可带负号，例如 `-3` 和 `0xff`。

## 文件结构

```text
ir 1
target 目标ID
[layout 布局标识]
顶层项...
```

- 第一行固定为 `ir 1`，即 IR 版本 1。
- `target` 行给出目标 ID。
- `layout` 行可选，给出目标的数据布局标识，须为非零整数并与目标一致，否则报告 `IR data layout does not match target`。省略时使用目标的布局。模块前端写出的 IR 总是带这一行。
- 其后是任意顺序的顶层项：全局对象、数据重定位、函数声明和函数定义。引用可以出现在被引用项之前。

## 类型

| 类型 | 含义 | 使用位置 |
| --- | --- | --- |
| `i32`、`i64` | 32 位和 64 位整数。符号性由具体指令表达 | 值、参数、返回值 |
| `ptr` | 指针。宽度由目标决定，`wasm32-none` 上为 32 位 | 值、参数、返回值 |
| `void` | 无值 | 只用于返回类型和调用 |
| `byval(大小, 对齐)` | 按值传递或返回的聚合，在函数体中是指向该聚合的 `ptr` | 函数参数、返回类型、调用 |
| `i8s`、`i8u`、`i16s`、`i16u` | 按 8 位或 16 位有符号、无符号传递的整数参数，在函数体中是 `i32` | 函数参数、`icall` 实参类型 |

`byval` 的大小为 1 到 4096，对齐为 1、2、4 或 8，大小须是对齐的倍数。块参数只能使用 `i32`、`i64` 和 `ptr`。

## 值

指令的操作数是 SSA 值或整数字面量。

- `%名称` 引用参数、块参数或指令结果。每个名称在函数内只能定义一次，且定义须支配使用。`alloc` 的结果不受支配检查限制。
- `i32` 操作数的字面量须在 `-2147483648` 到 `2147483647` 之间。
- `ptr` 操作数的字面量只能是 `0`，即空指针。

## 全局对象

```text
[local] global @名称 存储 大小, 对齐 [= {字节, ...}];
[local] extern global @名称 存储 大小, 对齐;
```

| 部分 | 取值 |
| --- | --- |
| 存储 | `data` 可写数据，`rodata` 只读数据，`bss` 零初始化数据 |
| 大小 | 1 到 32 MiB |
| 对齐 | 2 的幂，至多 4096 |
| 初值 | 每项 0 到 255 的字节，未列出的字节为 0。不能用于 `bss` 和 `extern`，对象须不超过 2 MiB |

`local` 使符号只在本对象内可见，对应 C 的文件作用域 `static`。`extern global` 声明在其他对象中定义的全局对象。

```text
global @count data 4, 4 = {42};
local global @table rodata 16, 8;
global @scratch bss 64, 8;
extern global @base data 8, 8;
```

## 数据重定位

```text
reloc @对象, 偏移, @符号 [, 加数];
```

在全局对象的指定偏移处写入符号地址，用于静态指针和函数指针表。写入宽度为指针宽度。

- 目标对象须已定义，存储为 `data` 或 `rodata`，偏移加指针宽度不超过对象大小。
- 被写入的字节须为零，同一对象中的重定位不能重叠。
- 符号可以是函数或全局对象。指向函数的重定位不能带加数。

```text
local global @table rodata 16, 8;
reloc @table, 0, @count;
reloc @table, 8, @bump;
```

## 函数

```text
[local] func @名称(参数, ...) -> 返回类型 [abi 形状] {
块...
}
[local] extern @名称(参数, ...) -> 返回类型 [abi 形状];
```

- 参数写成 `%名称: 类型`，至多 32 个。
- `extern` 声明在其他对象中定义的函数，不写 `func`。
- `local` 使函数只在本对象内可见。`local extern` 声明的函数不能被调用或取地址。
- `abi 形状` 是可选的正整数，记录函数签名的 ABI 摘要，供链接时核对跨对象调用。模块前端为每个函数写出这一项，手写 IR 可以省略。

可执行文件的入口是名为 `main` 的函数，可以写成 `func @main() -> i32` 或 `func @main(%argc: i32, %argv: ptr) -> i32`。Linux 托管目标的 `_start` 由链接器生成，IR 中不能定义同名函数或对象。

## 基本块

```text
标签[(参数, ...)]:
  指令...
  终结指令
```

函数体由一个或多个基本块组成。第一个块是入口块，不能有块参数。每个块以终结指令结束，终结指令只能出现在块末尾。解析器读到终结指令才结束当前块，缺少终结指令时，下一个块的标签按指令解析并报告语法错误，例如 `expected token: %`。块参数表示合流值，分支的实参个数和类型须与目标块的参数一致。分支先取出边上全部实参，再写入目标块参数，等同于并行复制。

```text title="loop.ir"
ir 1
target aarch64-macos-lp64

# 计算 1 + 2 + ... + n
func @sum(%n: i32) -> i32 {
entry:
  br loop(0, 1)
loop(%total: i32, %i: i32):
  %more = cmp lt.s i32 %n, %i
  cbr i32 %more, done(%total), body
body:
  %next = add.wrap.i32 %total, %i
  %step = add.wrap.i32 %i, 1
  br loop(%next, %step)
done(%result: i32):
  ret %result
}

func @main() -> i32 {
entry:
  %r = call i32 @sum(8)
  ret %r
}
```

```sh
ccx --emit=exe loop.ir -o loop
./loop; echo $?    # 36
```

## 指令

### 终结指令

| 指令 | 含义 |
| --- | --- |
| `ret` | 从 `void` 函数返回 |
| `ret 值` | 返回一个值。返回 `byval` 的函数返回指向结果聚合的指针 |
| `br 标签[(实参, ...)]` | 无条件跳转 |
| `cbr 类型 值, 标签1[(实参...)], 标签2[(实参...)]` | 值非零时跳到标签1，否则跳到标签2。类型为 `i32`、`i64` 或 `ptr` |
| `unreachable` | 标记不可达的位置，执行到时触发陷阱 |

### 整数运算

```text
%r = 运算.类型 a, b
```

类型后缀为 `i32` 或 `i64`，两个操作数和结果都是该类型。

| 运算 | 含义 |
| --- | --- |
| `add.wrap`、`sub.wrap`、`mul.wrap` | 环绕的加、减、乘 |
| `div.s`、`div.u` | 有符号、无符号除法 |
| `rem.s`、`rem.u` | 有符号、无符号取余 |
| `and`、`or`、`xor` | 按位与、或、异或 |
| `shl` | 左移 |
| `shr.s`、`shr.u` | 算术右移、逻辑右移 |

例如 `%q = div.s.i64 %a, %b`。除数为 0、有符号最小值除以 -1 以及移位数不小于位宽时，各目标的行为不一致，应避免出现。

验证器只检查运算名带 `.i32` 或 `.i64` 后缀，不核对运算名本身。拼错的运算名在 `--emit=ir` 时照常写出，生成机器码时才报告：

```text
bad.ir:5:3: target has no lowering rule for operation: foo.i32.reg (aarch64-macos-lp64)
```

### 比较

```text
%r = cmp 条件 类型 a, b
```

结果为 `i32` 的 0 或 1。

| 条件 | 含义 | 可用类型 |
| --- | --- | --- |
| `eq`、`ne` | 相等、不等 | `i32`、`i64`、`ptr` |
| `lt.s` | 有符号小于 | `i32`、`i64` |
| `lt.u` | 无符号小于 | `i32`、`i64`、`ptr` |

大于和小于等于通过交换操作数或对结果取反表达，例如 `a > b` 写成 `cmp lt.s i32 %b, %a`。

### 转换

| 指令 | 操作数 | 结果 |
| --- | --- | --- |
| `%r = sext i64 x`、`%r = zext i64 x` | `i32` | 符号扩展、零扩展到 `i64` |
| `%r = trunc i32 x` | `i64` | 截断为 `i32` |
| `%r = narrow.i8s i32 x`、`narrow.i8u`、`narrow.i16s`、`narrow.i16u` | `i32` | 保留低 8 位或 16 位，再按有符号或无符号扩展回 `i32` |
| `%r = ptrtoint i64 p`、`%r = ptrtoint i32 p` | `ptr` | 指针转整数 |
| `%r = inttoptr ptr x` | `i64` | 整数转指针 |

### 地址与栈对象

| 指令 | 含义 |
| --- | --- |
| `%p = addr @符号` | 取函数或全局对象的地址，结果为 `ptr` |
| `%p = alloc 大小, 对齐` | 在当前栈帧分配对象。大小 1 到 65536，对齐为 2 的幂且至多 256 |
| `%q = ptradd p, 偏移` | 指针加字节偏移，偏移为 `i64` |
| `%d = ptrdiff p, q` | 两个指针相差的字节数，结果为 `i64` |

### 内存访问

```text
%v = load [volatile] 类型 p [, align N]
store [volatile] 类型 p, 值 [, align N]
```

| 读写类型 | `load` 结果 | `store` 的值 |
| --- | --- | --- |
| `i32`、`i64`、`ptr` | 同类型 | 同类型 |
| `i8s`、`i8u`、`i16s`、`i16u` | 读 8 位或 16 位，按有符号或无符号扩展为 `i32` | 不可用 |
| `i8`、`i16` | 不可用 | `i32`，写入低 8 位或 16 位 |

`align N` 给出访问的对齐，须为 2 的幂且至多 4096。省略时按访问宽度对齐。`volatile` 保留每次访问。RV64 把较低对齐的普通读写展开为字节操作，并拒绝无法保持访问宽度的低对齐 `volatile` 读写。

```text
%slot = alloc 8, 4
%field = ptradd %slot, 4
store i32 %field, 42, align 4
%v = load i32 %field, align 4
```

### 调用

| 写法 | 含义 |
| --- | --- |
| `call void @f(实参, ...)` | 调用无返回值的函数 |
| `%r = call 类型 @f(实参, ...)` | 调用有返回值的函数 |
| `call byval(大小, 对齐) %dest, @f(实参, ...)` | 调用返回聚合的函数，结果写到 `%dest` 指向的存储 |
| `icall void %callee(类型 实参, ...)` | 间接调用，每个实参前写出类型 |
| `%r = icall 类型 %callee(类型 实参, ...)` | 有返回值的间接调用 |
| `icall byval(大小, 对齐) %dest, %callee(类型 实参, ...)` | 返回聚合的间接调用 |

- 直接调用的返回类型、实参个数和类型须与被调函数的声明一致，否则报告 `call does not match function signature`。
- 有返回值的调用必须写出结果名，不使用结果也一样。返回聚合的调用不写结果名，改用 `%dest`。
- `icall` 的实参类型可以是 `i32`、`i64`、`ptr`、`byval(大小, 对齐)` 或 `i8s` 等窄类型。窄类型的实参值为 `i32`。
- 按值传递聚合时，实参是指向调用方副本的 `ptr`。

```text title="pair.ir"
ir 1
target aarch64-macos-lp64

func @make_pair(%a: i32, %b: i32) -> byval(8, 4) {
entry:
  %out = alloc 8, 4
  store i32 %out, %a
  %hi = ptradd %out, 4
  store i32 %hi, %b
  ret %out
}

func @sum_pair(%p: byval(8, 4)) -> i32 {
entry:
  %a = load i32 %p
  %q = ptradd %p, 4
  %b = load i32 %q
  %s = add.wrap.i32 %a, %b
  ret %s
}

func @main() -> i32 {
entry:
  %pair = alloc 8, 4
  call byval(8, 4) %pair, @make_pair(20, 22)
  %f = addr @sum_pair
  %r = icall i32 %f(byval(8, 4) %pair)
  ret %r
}
```

```sh
ccx --emit=exe pair.ir -o pair
./pair; echo $?    # 42
```

## 符号与链接

- 未带 `local` 的函数和全局对象是全局符号，可以被其他对象引用。`local` 符号在不同对象间互不可见。
- 引用其他对象中的定义时，用 `extern @名称(...)` 或 `extern global @名称` 声明。
- 同一 IR 文件中，函数名、全局对象名不能重复，也不能同时是函数和全局对象。
- IR 中的名称是平台无关的链接名。生成 Mach-O 时写入目标格式规定的前缀，例如 `@triple` 在 Mach-O 符号表中是 `_triple`。

模块生成的符号可以在 IR 中直接引用。`extern "C"` 定义使用 C 链接名，模块中的普通函数和对象使用 `ccx.module.模块名.名称`。结构体方法的链接名由类型身份和方法名组成，并带各自的字节长度，例如 `example.counter` 模块中 `Counter::add` 的链接名为 `__ccx_m_34_ccx.module.example.counter.Counter_3_add`，接收者是第一个 `ptr` 参数。用 `--emit=ir` 可以查看模块实际生成的名称。

```ccx title="util.ccx"
module app.util;

extern "C" int triple(int value) {
    return value * 3;
}

export int square(int value) {
    return value * value;
}
```

```text title="use_util.ir"
ir 1
target aarch64-macos-lp64

extern @triple(%value: i32) -> i32;
extern @ccx.module.app.util.square(%value: i32) -> i32;

func @main() -> i32 {
entry:
  %a = call i32 @triple(4)
  %b = call i32 @ccx.module.app.util.square(5)
  %r = add.wrap.i32 %a, %b
  ret %r
}
```

```sh
ccx --target=aarch64-macos-lp64 util.ccx -o util.o
ccx use_util.ir -o use_util.o
ccx --target=aarch64-macos-lp64 --emit=exe use_util.o util.o -o use_util
./use_util; echo $?    # 37
```

使用 `heap` 或 `weak heap` 的模块会调用受管堆运行时，生成的 IR 中含有 `extern @__ccx_heap_allocate(...)`、`extern @__ccx_heap_release(...)` 等声明。这些入口由 `runtime.heap_abi` 模块定义，链接时要一起提供，见[构建清单](/tools/build-manifest/)和[受管堆运行时](/internals/managed-heap/)。

`foreach` 只在模块源码中是保留关键字。文本 IR 不受影响，`@foreach` 仍是合法的名称。

## 验证规则

解析后，验证器在优化和代码生成之前检查整个模块。优化的每一遍之后会再次验证。

| 检查 | 诊断示例 |
| --- | --- |
| 值已定义，类型匹配 | `undefined SSA value`、`SSA value has wrong type` |
| 定义支配使用 | `SSA definition does not dominate use` |
| 名称不重复 | `duplicate SSA definition`、`duplicate basic block`、`duplicate function`、`duplicate global object` |
| 分支目标存在，实参与块参数一致 | `unknown branch destination`、`branch argument count does not match block` |
| 入口块没有参数 | `entry block cannot have block parameters` |
| 调用与签名一致 | `undefined function`、`call does not match function signature` |
| 调用写出结果 | `standalone call requires void or a result destination` |
| 比较条件受支持 | `unsupported comparison` |
| 运算带类型后缀 | `operation requires a type suffix`、`unsupported integer type` |
| 转换的类型正确 | `invalid integer conversion destination` |
| 字面量适合类型 | `literal does not fit i32`、`pointer literal must be null` |
| 对齐和大小合法 | `invalid memory access alignment`、`invalid stack object size or alignment`、`invalid global object size or alignment`、`invalid byval size or alignment` |
| 全局初值合法 | `invalid initializer for global object`、`too many initializer bytes` |
| 符号存在 | `unknown address symbol`、`undefined internal symbol` |
| 数据重定位合法 | `data relocation exceeds initialized storage`、`data relocation requires zero initial bytes`、`overlapping data relocations`、`unknown data relocation symbol`、`function pointer relocation cannot have an addend` |
| 函数与全局对象不同名 | `symbol is both a function and a global object` |
| 目标和布局匹配 | `IR target does not match requested target`、`IR data layout does not match target` |

诊断带有 IR 文件中的行列位置：

```text
bad.ir:10:7: SSA definition does not dominate use: v
```

不可达的块仍要通过语法和名称检查，但不参与支配检查。

## 容量

| 项目 | 上限 |
| --- | --- |
| 每个模块的函数 | 1280 |
| 每个模块的全局对象 | 4096 |
| 每个模块的数据重定位 | 4096 |
| 每个函数的 SSA 值 | 4096 |
| 每个函数的基本块 | 256 |
| 每个函数的指令 | 4096 |
| 参数和实参 | 32 |
| 单个栈对象 | 64 KiB |
| 单个全局对象 | 32 MiB，带初值时 2 MiB |
| 机器码区 | 4 MiB |
