---
title: 结构体与方法
description: 用 `impl` 为结构体添加方法，理解接收者、`self` 和 `const` 方法。
sidebar:
  label: 3. 结构体与方法
  badge:
    text: 待写
    variant: caution
---

:::caution[编写中]
本章正文尚未完成。CCX 目前没有面向用户的输出接口，本章的示例将先用退出状态和 `#test` 展示结果。
:::

用 `impl` 为结构体添加方法，理解接收者、`self` 和 `const` 方法。

## 本章计划

- 在 `impl` 块中定义方法，`self` 指向接收者。
- 点调用传对象地址，箭头调用传指针，接收者只求值一次。
- `const` 方法与只读视图。
- 用普通字段组合结构体，方法不改变对象布局。
- 结构体内声明与 `Tag::name`。

## 目前可以参考

- [函数与结构体方法](/reference/functions/)
