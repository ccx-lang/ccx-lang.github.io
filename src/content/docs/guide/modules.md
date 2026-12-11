---
title: 模块
description: 把程序拆成多个模块，用 `import` 和 `export` 控制可见性。
sidebar:
  label: 5. 模块
sources:
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#私有定义的引用检查
  - LANGUAGE.md#单个模块文件
sourceCommit: befacc2
---

一个文件一个模块。程序由多个文件组成时，用 `import` 引入别的模块，用 `export` 决定哪些定义对外可见，再用构建清单把它们登记起来。CCX 没有头文件，声明和可见性都在源码里。

## 导出与导入

给文件作用域的声明加 `export` 就公开给导入方；导入方用 `别名::名字` 访问。

```ccx title="lib.ccx"
module example.lib;

export typedef struct Point {
    int x, y;
} Point;

export enum Mode { MODE_OFF, MODE_ON };

export const int limit = 10;

int helper(int value) {
    return value * 2;
}

export int twice(int value) {
    return helper(value);
}
```

```ccx title="app.ccx"
module example.app;
import example.lib as lib;

int main(void) {
    lib::Point p = {1, 2};
    enum lib::Mode mode = lib::MODE_ON;
    if (mode != lib::MODE_ON || lib::limit != 10)
        return 1;
    return lib::twice(p.y) == 4 ? 0 : 2;
}
```

多模块程序要用构建清单登记每个模块，并指定入口：

```text title="app.build"
module example.lib lib.ccx
module example.app app.ccx
entry example.app
```

```sh
CCX_TARGETS=$(dirname "$(dirname "$(realpath "$(command -v ccx)")")")/lib/ccx/targets
ccx build app.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o app
./app; echo $?    # 0
```

要点：

- `import 模块名 as 别名;` 必须写在所有文件作用域声明**之前**。
- 别名在本模块内须唯一。依赖图不能有环。每个模块最多导入 64 个模块。
- 清单里登记的模块名须与文件的 `module` 声明一致。
- `helper` 没有 `export`，所以只有 `example.lib` 自己能调用它。`twice` 导出了，导入方可以用。
- 导出枚举定义时，tag 和全部枚举常量一并公开，所以 `enum lib::Mode` 和 `lib::MODE_ON` 都能用。

## 有 tag 的类型要带类型关键字

访问导入的结构体、联合体和枚举时，除了限定名还要写相应的类型关键字：`struct lib::Counter`、`enum lib::Mode`。

但**能不能用 tag，取决于导出的是定义还是 `typedef`**。上例的 `lib.ccx` 导出的是 `typedef`，它公开布局和 `typedef` 名，不公开 tag：

- `lib::Point p = {1, 2};` 合法。
- `struct lib::Point p = {1, 2};` 报错 `module does not export structure tag`。

想让导入方用 tag，就导出具名结构体的定义：

```ccx
export struct Counter {
    int value;
};
```

## 方法的可见性随布局

方法不能单独导出，`impl` 块前也不能写 `export`。**结构体布局公开后，导入方就能调用它的方法**：

```ccx title="lib2.ccx"
module example.lib2;

export struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }

    int get(void) const {
        return self->value;
    }
}
```

```ccx title="app2.ccx"
module example.app2;
import example.lib2 as lib;

int main(void) {
    struct lib::Counter counter = {0};
    counter.add(40);
    counter.add(2);
    return counter.get() == 42 ? 0 : 1;
}
```

```sh
ccx build app2.build --target-file="$CCX_TARGETS/aarch64-macos-lp64.target" -o app2
./app2; echo $?    # 0
```

`app2.build` 与 `app.build` 同形，登记 `example.lib2` 和 `example.app2`，入口是 `example.app2`。

布局公开还有两条值得记住：

- **按值包含的字段类型一并公开布局**，包括匿名结构体和未导出的结构体。所以导入方能访问嵌套字段、复制外层对象、用 `{0}` 清零，也能调用那些内层类型的方法。
- **经指针引用的结构体不随之公开**。只导出前置声明 `export struct Handle;` 就得到不透明类型：导入方能保存和传递指针，但访问字段报错 `incomplete structure type`。这是隐藏实现细节的常用手法。

完整规则见[结构体布局的公开](/reference/modules/#结构体布局的公开)。

## 私有定义必须可达

没有 `export` 的文件作用域定义都是私有的（写不写 `static` 都一样）。它们必须能从本次构建的根到达，否则报错。

根包括：导出定义、C ABI 定义、`entry` 选中的入口函数，以及显式点名的输出符号。所以：

- 导出的函数是根，它调用的私有函数跟着可达。上例的 `helper` 被导出的 `twice` 调用，因此合法。
- 只被私有 `main` 调用的定义，靠 `entry` 选中 `main` 才可达。
- 互相调用但外部进不去的一组定义，仍然全部报错。

诊断会一次列出所有不可达的定义：

```text
unused.ccx:5:1: unreferenced private definition: pong
unused.ccx:9:1: unreferenced private definition: ping
unused.ccx:13:1: unreferenced private definition: table
ccx: private definition check failed
```

这条检查的用意是不让死代码留在产物里。删掉它，或者让它从根可达，即可通过。细节见[私有定义的引用检查](/reference/modules/#私有定义的引用检查)。

## 常见报错

下面每条都实测过：

| 情形 | 报错 |
| --- | --- |
| 访问未导出的名字 | `module does not export identifier: helper` |
| 用 tag 命名只导出了 `typedef` 的结构体 | `module does not export structure tag` |
| 文件的 `module` 声明与清单登记名不符 | `module declaration does not match manifest: example.other` |
| 模块互相导入形成环 | `module import cycle reaches: example.cycle_a` |
| `export` 与 `static` 同用 | `conflicting storage classes` |
| `impl` 块前写 `export` | `member method linkage follows its structure` |

## 单文件编译的边界

单个模块文件可以不用清单直接编译（见[从 C 到 CCX](/guide/first-module/)），但它只能导入 `target.layout` 和 `target.linux` 这两个目标模块。导入源码模块会报错——多文件程序一律用清单和 `ccx build`。

## 下一步

- [多模块项目与构建清单](/guide/build-manifest/)：清单的完整指令、缓存与多目标构建。
- [和 C 代码协作](/guide/c-interop/)：把 C 对象纳入同一个构建。
- [模块与名称](/reference/modules/)：本章规则的完整定义。
