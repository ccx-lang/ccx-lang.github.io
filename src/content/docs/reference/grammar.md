---
title: 语法汇总
description: 汇集语言参考各页的 EBNF 语法片段，按主题排列并注明出处。
sources:
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#目标配置
  - LANGUAGE.md#类型声明与初始化
  - LANGUAGE.md#impl-块
  - LANGUAGE.md#表达式与语句
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#声明分配与借用
  - src/c.ccx
sourceCommit: befacc2
---

本页汇集语言参考中的全部 EBNF 片段，按主题排列，每段注明出处页面。记法见[记法说明](/reference/notation/#ebnf-记法)。EBNF 只描述记号的排列，版面要求和语义约束见各出处页面。

## 模块文件

出处：[模块与名称](/reference/modules/#模块文件)

```text
module-file         = "module" module-name ";" { module-import } { file-item } ;
module-name         = identifier { "." identifier } ;
module-import       = [ configuration ] "import" module-name "as" identifier ";" ;
file-item           = [ function-attributes ] [ "export" ] declaration-or-definition
                    | impl-block
                    | static-assertion ;
qualified-name      = identifier [ "::" identifier ] ;
```

## 函数属性

出处：[属性与内建](/reference/attributes/#函数属性)

```text
function-attributes = "#" "attr" "[" [ function-attribute { "," function-attribute } [ "," ] ] "]" ;
function-attribute  = "noreturn" ;
```

## 目标配置

出处：[目标配置](/reference/config/#条件导入)

```text
configuration = "#" "config" "[" condition "]" ;
condition     = conjunction { "||" conjunction } ;
conjunction   = predicate { "&&" predicate } ;
predicate     = "!" predicate | "(" condition ")"
              | "target" "." property ( "==" | "!=" ) string-literal ;
property      = "os" | "arch" | "abi" ;
```

## 声明

出处：[声明与初始化](/reference/declarations/#声明形式)

```text
object-declaration = type-specifiers init-declarator
                     { "," init-declarator } ";" ;
init-declarator    = declarator [ "=" initializer ] ;
initializer        = assignment-expression
                   | "{" initializer { "," initializer } [ "," ] "}" ;
function-signature = return-type identifier "(" [ parameter-list ] ")" ;
parameter-list     = "void" | parameter { "," parameter } ;
parameter          = type-specifiers [ declarator ] ;
```

## 静态断言

出处：[声明与初始化](/reference/declarations/#静态断言)

```text
static-assertion   = "static_assert" "(" constant-expression
                     [ "," string-literal { string-literal } ] ")" ";" ;
```

## 受管堆与借用

出处：[受管堆与借用](/reference/heap/#语法)

以下规则来自 ccx 仓库的受管堆语法设计文档 `MEMORY_PRIMITIVES_DESIGN.md`。`heap`、`weak` 和 `span` 不是关键字，只在[前缀的识别](/reference/heap/#前缀的识别)所述的位置作为前缀。

```text
heap-prefix     = [ "weak" ] "heap" ;
heap-type       = heap-prefix element-type ;
allocation      = "heap" element-type identifier
                  ( "[" assignment-expression "]"
                  | "[" integer-constant-expression "]" "=" braced-initializer ) ";" ;
heap-local      = heap-type identifier [ "=" assignment-expression ] ";" ;
span-local      = "span" element-type identifier "=" assignment-expression ";" ;
span-parameter  = "span" element-type [ identifier ] ;
```

## `impl` 块

出处：[函数与结构体方法](/reference/functions/#impl-块)

```text
impl-block  = "impl" identifier "{" { impl-method } "}" ;
impl-method = function-signature [ "const" ] compound-statement ;
```

## 语句

出处：[语句](/reference/statements/#语法)

```text
compound-statement = "{" { block-item } "}" ;
block-item         = declaration | static-assertion | statement ;
statement          = compound-statement | [ expression ] ";"
                   | "if" "(" expression ")" statement [ "else" statement ]
                   | "while" "(" expression ")" statement
                   | "do" statement "while" "(" expression ")" ";"
                   | "for" "(" for-init [ expression ] ";" [ expression ] ")" statement
                   | "foreach" "(" [ identifier "," ] identifier "in" expression ")" statement
                   | "switch" "(" expression ")" statement
                   | ( identifier | "case" constant-expression | "default" ) ":" statement
                   | "return" [ expression ] ";" | "goto" identifier ";"
                   | ( "break" | "continue" ) ";" ;
for-init           = declaration | [ expression ] ";" ;
```

`foreach` 语句的规则见[语句](/reference/statements/#foreach)。表达式的语法沿用 C，运算符的优先级与结合性见[表达式](/reference/expressions/#优先级与结合性)。

## 测试声明

出处：[测试声明](/reference/tests/#语法)

以下规则由本站根据编译器实现整理，ccx 仓库的语言参考中没有对应的 EBNF。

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
