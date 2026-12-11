---
title: 堆内存与借用
description: 用 heap 分配堆内存，用 weak heap 观察对象，用 span 借用数据，用 foreach 遍历元素。
sidebar:
  label: 4. 堆内存与借用
  badge:
    text: 待写
    variant: caution
---

:::caution[编写中]
本章正文尚未完成。CCX 目前没有面向用户的输出接口，本章的示例将先用退出状态和 `#test` 展示结果。
:::

用 `heap` 分配堆内存，用 `weak heap` 观察对象，用 `span` 借用数据，用 `foreach` 遍历元素。

## 本章计划

- `heap int data[n];` 分配零初始化的元素，离开作用域时自动释放。
- 复制拥有型引用，函数返回时把引用交给调用方。
- 用 `weak heap` 观察对象，用之前先取得拥有型引用并检查是否为空。
- 用 `span` 把数组或堆数据借给函数，`span_size` 和 `span_sub` 取长度和子视图。
- 用 `foreach` 遍历元素，可同时取得下标。
- 结构体字段持有堆对象时的清理顺序。
- 构建受管堆程序需要的运行时模块和分配器。

## 目前可以参考

- [受管堆与借用](/reference/heap/)
- [语句](/reference/statements/)
- [构建清单](/tools/build-manifest/)
