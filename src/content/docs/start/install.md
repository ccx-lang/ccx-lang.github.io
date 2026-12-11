---
title: 安装
description: 用安装脚本安装 CCX 发布版，手动下载并校验发布包，或从源码构建开发版。
sources:
  - README.md#安装
  - README.md#构建宿主版与交叉编译
  - RELEASE.md#范围
  - RELEASE.md#发布包
  - RELEASE.md#版本命令与目标查找
  - RELEASE.md#一键安装
  - LANGUAGE.md#命令行版本与目标查找
  - install.sh
  - Makefile
sourceCommit: befacc2
---

CCX 发布包可在 Linux x86-64、AArch64、RV64 和 macOS ARM64、x86-64 上安装。一条命令即可下载、校验并安装最新正式版。每个包都附带全部 8 个目标的描述文件，装好就能交叉编译。

:::note[版本说明]
本站描述 `main` 分支的开发版 0.2.0-dev，最新正式版是 0.1.0。不写构建清单、直接用 `ccx` 编译单个模块文件从 0.2.0 起才支持，0.1.0 会把 `.ccx` 文件当作文本 IR 读取并报错。0.2.0 发布之前，要运行[快速上手](/start/quick-start/)中的示例，请按本页“从源码构建”一节构建开发版。两版的差异见[不兼容变更与迁移](/project/breaking-changes/)。
:::

## 一键安装

```sh
curl -fsSL https://raw.githubusercontent.com/ccx-lang/ccx/main/install.sh | sh
```

脚本默认把最新正式版安装到 `$HOME/.local`。按提示把 `$HOME/.local/bin` 加入 `PATH`，再确认版本：

```sh
export PATH="$HOME/.local/bin:$PATH"
ccx --version
```

`ccx --version` 输出一行 `ccx X.Y.Z`，以状态 0 退出。

### 指定版本与前缀

在 `sh -s --` 之后给出选项：

```sh
curl -fsSL https://raw.githubusercontent.com/ccx-lang/ccx/main/install.sh | sh -s -- --version v0.1.0 --prefix /usr/local
```

| 选项 | 环境变量 | 默认值 | 含义 |
| --- | --- | --- | --- |
| `--version` | `CCX_VERSION` | `latest` | `latest`、`vX.Y.Z` 或预发布版 `vX.Y.Z-rc.N`。`latest` 只选正式版。 |
| `--prefix` | `CCX_PREFIX` | `$HOME/.local` | 安装前缀，需要有写权限。相对路径按当前目录解析。 |
| | `CCX_DOWNLOAD_URL` | GitHub Releases | 下载地址，用于测试，可以是 `file://` 开头的本地目录。 |

命令行选项优先于环境变量。

### 安装脚本做了什么

- 按 `uname -s` 和 `uname -m` 选择发布包。Apple Silicon 上经 Rosetta 运行的 shell 也选择 `aarch64-macos-lp64` 包。不支持的平台报错退出，并列出可用的包。
- 用 `curl` 或 `wget` 下载发布包和 `SHA256SUMS`，用 `sha256sum` 或 `shasum -a 256` 校验。摘要不符或下载不完整时不改动安装目录。
- 解压到前缀下的临时目录，运行包内编译器的 `--version`，再为本机目标编译并运行一个示例。全部通过后才启用新版本。
- 每个版本装在自己的目录，`PREFIX/bin/ccx` 是指向当前版本的符号链接，切换是一次原子改名。保留上一个版本供回退，删除更早的版本。
- `PREFIX/bin/ccx` 已存在且不是指向 `PREFIX/lib/ccx/` 的链接时，脚本报错退出，不覆盖其他程序。
- 用文件锁防止并发安装：Linux 上需要 `flock` 命令，macOS 上使用系统自带的 `perl`。安装中断后可以直接重试。

安装后的目录结构：

```text
PREFIX/
  bin/ccx -> PREFIX/lib/ccx/0.1.0/bin/ccx
  lib/ccx/0.1.0/
    bin/ccx
    lib/ccx/targets/        全部 *.target、*.target.reloc 和 *.imports
    share/doc/ccx/          README.md、LICENSE、CHANGELOG.md
    BUILDINFO
```

`BUILDINFO` 记录版本、源码提交、目标、构建命令和各阶段的 SHA-256。包内编译器就是该版本在 CI 中三代自举出的 Stage 3。

## 目标描述的位置

`--target=ID` 按以下顺序查找目标描述：

1. 编译器位于发布包的 `bin/`，且上一级目录有 `BUILDINFO` 时，读取包内的 `lib/ccx/targets/ID.target`。通过符号链接启动时，按实际文件的位置判断。
2. 否则读取当前目录下的 `targets/ID.target`。

所以安装后的 `ccx` 在任何目录都能用 `--target=ID`，并且总是使用与自身同版本的描述。

`--target-file=FILE` 和构建清单中的 `target` 使用显式路径，不经过上述查找。安装脚本把目标描述放在 `PREFIX/lib/ccx/版本/lib/ccx/targets/`。构建清单需要目标描述的路径时，可以把这个目录复制到项目里，重定位表和导入清单随描述一起复制：

```sh
cp -R "$(dirname "$(realpath "$(command -v ccx)")")/../lib/ccx/targets" .
```

之后清单可以写 `target targets/riscv64-linux-lp64.target`。清单的写法见[构建清单](/tools/build-manifest/)。

## 手动下载与校验

发布资源的文件名不带版本号，最新正式版可从 `releases/latest/download/` 取得：

```text
ccx-aarch64-linux-lp64.tar.gz
ccx-x86-64-linux-lp64.tar.gz
ccx-riscv64-linux-lp64.tar.gz
ccx-aarch64-macos-lp64.tar.gz
ccx-x86-64-macos-lp64.tar.gz
SHA256SUMS
```

先按 `SHA256SUMS` 校验所选归档，再解压。以 Apple Silicon macOS 为例：

```sh
curl -fLO https://github.com/ccx-lang/ccx/releases/latest/download/ccx-aarch64-macos-lp64.tar.gz
curl -fLO https://github.com/ccx-lang/ccx/releases/latest/download/SHA256SUMS
shasum -a 256 --ignore-missing -c SHA256SUMS
tar -xzf ccx-aarch64-macos-lp64.tar.gz
ccx-0.1.0-aarch64-macos-lp64/bin/ccx --version
```

Linux 上把校验命令换成 `sha256sum --ignore-missing -c SHA256SUMS`。指定版本时把地址中的 `latest/download` 换成 `download/v0.1.0`。全部版本见 [GitHub Releases](https://github.com/ccx-lang/ccx/releases)。

解压后的目录就是完整的安装，可以直接启动包内的 `bin/ccx`，也可以把它的 `bin/` 加入 `PATH`。

### macOS 隔离属性

用 `curl` 下载的文件没有隔离属性，macOS 会直接运行 CCX 自带签名的程序。用浏览器下载的归档解压后可能带有 `com.apple.quarantine` 属性。校验摘要后，对包目录移除该属性：

```sh
xattr -dr com.apple.quarantine ccx-0.1.0-aarch64-macos-lp64
```

CCX 的 macOS 程序使用 ad hoc 签名，没有经过 Apple 公证。

## 卸载

删除安装前缀下的命令链接和版本目录。默认前缀为：

```sh
rm "$HOME/.local/bin/ccx"
rm -rf "$HOME/.local/lib/ccx"
```

## 从源码构建

宿主版用宿主 C 工具链构建，需要 `git`、`make` 和支持 C11 的 C 编译器。

```sh
git clone https://github.com/ccx-lang/ccx.git
cd ccx
make
./ccx --version
```

`make` 会取出 `Makefile` 中固定的若干历史提交，先构建出把模块源码投影为 C 的种子，再编译当前源码。因此需要完整克隆，浅克隆和 GitHub 为 tag 生成的源码归档都缺少这些历史。

生成的 `./ccx` 不在发布包布局中，`--target=ID` 只读取当前目录下的 `targets/`，所以要在仓库根目录使用，或者用 `--target-file=FILE` 给出描述的路径。要在任意目录使用，按发布包的布局放置编译器和目标描述。下面以 `$HOME/ccx-dev` 为例：

```sh
mkdir -p "$HOME/ccx-dev/bin" "$HOME/ccx-dev/lib/ccx/targets"
cp ccx "$HOME/ccx-dev/bin/"
cp targets/*.target targets/*.target.reloc targets/*.imports "$HOME/ccx-dev/lib/ccx/targets/"
./ccx --version | sed 's/^ccx /version /' > "$HOME/ccx-dev/BUILDINFO"
export PATH="$HOME/ccx-dev/bin:$PATH"
```

编译器只检查 `BUILDINFO` 是否存在，内容按发布包的格式写一行版本即可。从种子自举各代编译器的流程见[自举](/internals/bootstrap/)。

## 下一步

- [快速上手](/start/quick-start/)：编译并运行第一个程序。
- [支持的目标](/targets/support/)：各目标的输出格式、验证方式和发布包覆盖的宿主。
