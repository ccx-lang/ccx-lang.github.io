---
title: 和 C 代码协作
description: 用 `extern "C"` 调用 C 编译器生成的对象，或把 CCX 函数提供给 C 调用。
sidebar:
  label: 7. 和 C 代码协作
  badge:
    text: 待写
    variant: caution
---

:::caution[编写中]
本章正文尚未完成。CCX 目前没有面向用户的输出接口，本章的示例将先用退出状态和 `#test` 展示结果。
:::

用 `extern "C"` 调用 C 编译器生成的对象，或把 CCX 函数提供给 C 调用。

## 本章计划

- 用 `extern "C"` 声明外部 C 函数和对象。
- 用 C 编译器生成对象，再与 CCX 产物一起链接。
- 类型布局和调用约定需要对齐的地方。
- 平台库的导入清单。

## 目前可以参考

- [C 链接](/reference/c-linkage/)
- [平台库导入清单](/targets/import-libraries/)
