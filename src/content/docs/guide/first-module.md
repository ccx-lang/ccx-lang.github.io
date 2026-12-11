---
title: 从 C 到 CCX：一个模块一个文件
description: 用一个单文件模块认识 CCX 程序的结构、编译命令和运行结果。
sidebar:
  label: 1. 从 C 到 CCX：一个模块一个文件
  badge:
    text: 待写
    variant: caution
---

:::caution[编写中]
本章正文尚未完成。CCX 目前没有面向用户的输出接口，本章的示例将先用退出状态和 `#test` 展示结果。
:::

用一个单文件模块认识 CCX 程序的结构、编译命令和运行结果。

## 本章计划

- 一个 `.ccx` 文件就是一个模块：`module` 声明与模块名。
- `main` 的写法与退出状态，CCX 程序目前如何表达结果。
- 用 `ccx --emit=exe` 生成本机程序，用 `--target=ID` 交叉生成。
- 编译错误长什么样：CCX 只报错误，不报警告。

## 目前可以参考

- [快速上手](/start/quick-start/)
- [模块与名称](/reference/modules/)
- [ccx 命令行](/tools/cli/)
