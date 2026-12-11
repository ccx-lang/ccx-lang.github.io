---
title: 测试声明
description: 原生单元测试的源码语法：测试根、#test 与 #test[...] 选项、assert 断言和 #mutate 变异范围。
sources:
  - LANGUAGE.md#原生单元测试
  - LANGUAGE.md#ir-变异测试
  - src/c.ccx
sourceCommit: befacc2
---

本页规定原生单元测试和 IR 变异测试在源码中的写法：测试根、`#test` 及其选项、`assert` 断言和 `#mutate` 变异范围。`ccx test` 的命令行选项、结果判定和输出见 [ccx test 与覆盖率](/tools/test-and-coverage/)。

## 语法

```text
test-definition  = "#" "test" [ "[" test-options "]" ]
                   { mutation-scope }
                   "void" identifier "(" "void" ")" compound-statement ;
test-options     = "exit" "=" constant-expression
                   [ "," "stderr" "=" string-literal { string-literal } ] ;
mutation-scope   = "#" "mutate" "[" mutation-target { "," identifier } "]" ;
mutation-target  = "module" identifier | qualified-name ;
assert-statement = "assert" "(" expression ")" ";" ;
```

这组规则由本站根据编译器实现整理。`#test` 和 `#mutate` 还须满足下文的版面要求。

## 测试根

测试声明只能出现在测试根中：

- 清单用 `test 模块名` 登记的独立测试模块。它可以导入其他模块的公开接口。
- 清单用 `test-source 模块名 路径` 为已登记模块指定的测试文件。它可以访问该模块的私有实现。

在其他模块中使用 `#test` 或 `#mutate` 时报错 `test syntax requires a test root; use test-source or a separate test module`。`ccx build` 遇到这种情况以状态 1 结束，`ccx test` 以状态 2 结束。显式选入普通构建的独立测试模块也遵循这条规则。

### 测试文件

- 测试文件的 `module` 声明须与被测模块同名，每个模块至多登记一个测试文件。
- 登记了 `test-source` 的模块以该文件提供用例，清单不能再为同一模块登记 `test`。此时 `#test` 须写在测试文件中，不能写在被测模块的源码里。
- 测试文件可以直接使用被测模块的私有函数、类型、数据和导入别名，也可以声明自己的导入和辅助定义。
- 测试文件中的名字不能覆盖被测模块的名字，否则报错 `test declaration shadows production name`。测试文件的导入别名也不能与被测模块的别名相同。
- 测试文件不能写 `export` 和 `extern "C"` 声明，不能给被测模块的结构体添加方法。
- 生产源码按普通语义编译，看不到测试文件中的定义。普通构建跳过测试文件及其导入。
- WebAssembly 构建拒绝带有 `test-source` 的清单。

## `#test`

- `#test` 从行首开始（前面只能有空白）并独占一行，标记紧随其后的测试函数。
- 测试函数须写成 `void 名称(void)` 并给出函数体。参数列表不能写成 `()`。
- 测试的全名是 `模块名::测试名`。同一模块中的测试名不能重复。
- 每个测试在独立的进程中运行，从自己的全局状态开始。
- 测试函数正常返回且进程以状态 0 结束时通过。

### 退出状态与标准错误

- `#test[exit=N]` 声明测试应在返回前以状态 `N` 结束进程。`N` 是 0 到 255 的整型常量表达式。该写法用于检验经退出路径结束的代码。
- 带 `exit=` 的测试在函数正常返回、以其他状态退出、收到信号、超时或断言失败时均判为失败。
- `#test[exit=N, stderr="诊断片段"]` 同时要求捕获的标准错误包含指定的连续字节。片段使用非空字符串字面量，可以用转义表示换行，不得含 NUL 字节。
- `exit` 须写在前面，`stderr` 只能跟在 `exit` 之后。其他选项名报错 `unknown test option`。
- 普通运行和变异运行都匹配退出状态及标准错误。

下面的测试模块在 macOS 上运行，`write` 和 `exit` 来自系统的 libSystem：

```ccx title="exit_test.ccx"
module tests.exits;

extern "C" long write(int fd, const void *bytes, unsigned long size);
#attr[noreturn]
extern "C" void exit(int status);

#attr[noreturn]
static void fail(const char *message, unsigned long size) {
    write(2, message, size);
    exit(1);
}

#test[exit=1, stderr="bad input\n"]
void reports_bad_input(void) {
    fail("error: bad input\n", 17);
}

#test[exit=0]
void exits_cleanly(void) {
    exit(0);
}
```

```text title="exits.build"
module tests.exits exit_test.ccx
test tests.exits
```

## 断言

- 测试根模块和测试文件中的任意函数都可以写 `assert(表达式);`，包括供多个测试调用的辅助函数和方法。
- 条件只求值一次。条件为假时报告断言的源码位置和表达式，并立即结束当前测试进程。
- 测试根把 `assert` 保留给断言语句，不能声明名为 `assert` 的名称，否则报错 `assert is reserved in a native test root module`。
- 生产模块中的 `assert` 按普通标识符处理。

## IR 变异测试

在 `#test` 和测试函数定义之间可以写一条或多条 `#mutate[范围]`。每条 `#mutate` 独占一行。

- 范围可以是本模块的函数、以导入别名限定的公开函数，或作为模块范围的 `module 别名`。模块范围包括私有辅助函数。
- 以别名限定的函数须是导出函数，否则报错 `mutation target must be an exported function`。`module` 范围须是导入的源码模块。
- 选择 C ABI 函数时，根据链接符号查找本次构建中的实际定义。
- 可以在范围后用逗号指定算子组，例如 `#mutate[module bytes, comparison]`。省略时默认启用 `arithmetic`、`comparison` 和 `bitwise`，其余各组须显式选取。未知的组名报错 `unknown mutation operator group`。
- 不在 `#test` 之后的 `#mutate` 报错 `#mutate must follow #test`。
- 某条 `#mutate` 在所选算子组中找不到变异点时，测试命令报告该标记的位置。
- 不带 `--mutate` 的 `ccx test` 同样检查范围。未知函数、未导出或没有 CCX 定义的目标在两种模式下给出相同的诊断。

可选的算子组：

```text
arithmetic  comparison  bitwise  branch  return  shift  remainder  unary
constant  delete  pointer  function  condition  case  call  call_result
assignment  parameter  constant_one  direction  arithmetic_extra
bitwise_extra  negate  boundary  logical  loop_jump  string
```

各组的变异内容、跳过规则和结果判定见 [ccx test 与覆盖率](/tools/test-and-coverage/)。

## 示例

`bytes.ccx` 是被测模块，`bytes_test.ccx` 是它的测试文件，`bytes_api_test.ccx` 是只使用公开接口的独立测试模块：

```ccx title="bytes.ccx"
module example.bytes;

export int compare(const char *a, const char *b, int n) {
    for (int i = 0; i < n; i++) {
        if (a[i] != b[i])
            return a[i] < b[i] ? -1 : 1;
    }
    return 0;
}

static int clamp(int value, int limit) {
    return value > limit ? limit : value;
}

export int compare_prefix(const char *a, const char *b, int n) {
    return compare(a, b, clamp(n, 4));
}
```

```ccx title="bytes_test.ccx"
module example.bytes;

#test
void clamp_keeps_small_values(void) {
    assert(clamp(3, 4) == 3);
    assert(clamp(9, 4) == 4);
}
```

```ccx title="bytes_api_test.ccx"
module tests.bytes;
import example.bytes as bytes;

static void check_order(const char *low, const char *high) {
    assert(bytes::compare(low, high, 1) < 0);
}

#test
#mutate[bytes::compare, comparison]
void orders_bytes(void) {
    check_order("a", "b");
    assert(bytes::compare("b", "a", 1) > 0);
    assert(bytes::compare("ab", "ab", 2) == 0);
    assert(bytes::compare_prefix("abcdX", "abcdY", 5) == 0);
}
```

```text title="tests.build"
module example.bytes bytes.ccx
test-source example.bytes bytes_test.ccx
module tests.bytes bytes_api_test.ccx
test tests.bytes
```

`bytes_test.ccx` 直接调用私有函数 `clamp`。`bytes_api_test.ccx` 只能通过别名 `bytes` 调用导出函数，`#mutate` 对 `bytes::compare` 启用 `comparison` 组。
