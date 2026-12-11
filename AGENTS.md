# CCX 文档站协作约定

本仓库是 CCX 文档站 <https://ccx-lang.github.io>，用 Astro Starlight 构建。语言与编译器的源码和权威文档在 [ccx-lang/ccx](https://github.com/ccx-lang/ccx)。

## 构建与预览

```sh
npm ci
npm run dev      # 本地预览
npm run build    # 生成 dist/，同时校验站内链接和锚点
```

`npm run build` 失败时不要提交。`starlight-links-validator` 会拒绝失效的站内链接和标题锚点。

## 目录与侧栏

- 页面放在 `src/content/docs/`，路径用英文，标题用中文。侧栏在 `astro.config.mjs` 中按三个分区配置：学习（`start/`、`guide/`）、参考（`reference/`、`tools/`、`targets/`）、项目（`project/`、`internals/`）。新增页面时同时登记到侧栏。
- 语言指南按顺序读，讲“怎么用”。语言参考按条目查，讲“规则是什么”。同一规则在参考中给出完整定义，指南只讲到够用并链接到参考。

## 页面元信息

```yaml
---
title: 模块与名称
description: 一句话说明本页内容。
sources:
  - LANGUAGE.md#模块与名称
sourceCommit: 49ab89c
---
```

- `sources` 记录本页依据的 ccx 仓库文件和章节，`sourceCommit` 记录读取时的提交。ccx 文档或实现更新后，按这两项核对页面是否过时。
- 未完成的页面在元信息中保留 `sidebar.badge`（文字“待写”，变体 `caution`），正文开头用 `:::caution[编写中]` 列出缺少的内容。页面完成后删除两者。

## 写作

- 用中文书写，句子简短直接，先给结论。沿用 ccx 文档的术语：模块、构建清单、目标描述、目标包、文本 IR、私有定义、接收者。
- 从 ccx 文档整理的内容保持原有语义，可以调整顺序和措辞，不添加 ccx 源码与文档都不支持的行为描述。发现文档与实现不一致时，以实现为准，并在提交说明中记录。
- 本站描述 ccx 仓库 `main` 分支的当前行为，即开发版。已发布版本与开发版不同的地方，在[不兼容变更与迁移](/project/breaking-changes/)中记录。
- 命令按安装后的用法书写：`ccx` 在 `PATH` 中，用 `--target=ID` 选择目标。仓库内开发者使用的 `./ccx` 写法只出现在编译器内部分区。

## 代码块

- CCX 源码用 `ccx`，命令用 `sh`，构建清单、文本 IR 和 EBNF 用 `text`。`ccx` 高亮语法在 `src/grammars/ccx.tmLanguage.json`。
- 页面中的每段 CCX 示例和命令都要用当前编译器实际执行一遍：能在本机运行的目标检查退出状态和输出，其他目标至少检查生成成功。示例需要多个文件时，用文件名标题标出每个文件。

## 链接

- 站内链接写绝对路径并带结尾斜杠，例如 `/reference/modules/`，锚点用页面标题生成的 id。
- 尚未搬上本站的 ccx 文档链接到 GitHub，例如 `https://github.com/ccx-lang/ccx/blob/main/DESIGN.md#开发门禁`。
