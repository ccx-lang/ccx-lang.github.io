---
title: 模块与名称
description: 模块声明、导入、名称查找、导出与布局公开，以及私有定义的引用检查。
sources:
  - LANGUAGE.md#模块与名称
  - LANGUAGE.md#私有定义的引用检查
  - LANGUAGE.md#单个模块文件
  - src/build.ccx
  - src/c.ccx
sourceCommit: befacc2
---

本页规定模块文件的结构、导入与限定名、名称的可见性、`export` 与结构体布局的公开，以及构建对私有定义的引用检查。

## 模块文件

```text
module-file         = "module" module-name ";" { module-import } { file-item } ;
module-name         = identifier { "." identifier } ;
module-import       = [ configuration ] "import" module-name "as" identifier ";" ;
file-item           = [ function-attributes ] [ "export" ] declaration-or-definition
                    | impl-block
                    | static-assertion ;
function-attributes = "#" "attr" "[" [ function-attribute { "," function-attribute } [ "," ] ] "]" ;
function-attribute  = "noreturn" ;
qualified-name      = identifier [ "::" identifier ] ;
```

- 每个源文件以 `module` 声明开头，声明且只声明一个模块。
- 模块名由点分隔的标识符组成，例如 `example.counter`。各段不能是 `bool`、`unreachable` 等[保留关键字](/reference/lexical/#关键字)。使用构建清单时，模块名须与清单中登记的名称一致，否则报错 `module declaration does not match manifest`。
- 以 `target.` 开头的模块名保留给目标模块，源码模块不能使用，否则报错 `module name reserved for target declarations`。
- 导入位于所有文件作用域声明之前。声明之后再写 `import` 或 `#config` 会报错。
- `configuration` 是 `#config[...]` 条件，见[目标配置](/reference/config/)。`function-attributes` 见[属性与内建](/reference/attributes/#函数属性)，`impl-block` 见[函数与结构体方法](/reference/functions/)，`static-assertion` 见[声明与初始化](/reference/declarations/#静态断言)。

## 导入

- `import 模块名 as 别名;` 让本模块通过别名访问另一个模块的导出名称。
- 本模块中启用的导入别名须唯一，重复时报错 `duplicate import alias`。条件为假的导入不参与检查，因此互斥的条件导入可以共用别名。
- 模块依赖图不能有环，出现环时报错 `module import cycle reaches`。
- 每个模块最多导入 64 个模块。
- `target.layout` 和 `target.linux` 是编译器按输出目标提供的目标模块，见[目标配置](/reference/config/#目标模块)。

## 名称与限定名

- 模块内按 C 的词法作用域查找本模块的声明。名称须先声明后使用。
- 文件作用域的普通名称在本模块内可见，不论是否导出。
- 导入方用 `别名::名称` 访问导出的函数、对象、枚举常量和 `typedef` 名称。
- 有 tag 的类型还需要相应的类型关键字，例如 `struct counter::Counter` 或 `enum options::Mode`。
- 访问未导出的名称时报错 `module does not export identifier`。用 tag 命名未导出的结构体时报错 `module does not export structure tag`。

## 导出

文件作用域的声明前加 `export` 即公开给导入方。可以导出类型、枚举常量、`typedef` 名称、函数和对象。

- 没有 `export` 的文件作用域定义都是私有定义，只在本模块内可见。私有定义可以省略 `static`，写上也不改变可见性。
- `export` 不能与 `static` 同用，否则报错 `conflicting storage classes`。
- `impl` 块和静态断言不能导出。方法的可见性随结构体布局，见下文。
- 函数属性写在 `export` 之前，例如 `#attr[noreturn] export void fail(void);`。
- 导出枚举定义时，tag 和全部枚举常量一并公开。

```ccx title="lib.ccx"
module example.lib;

export typedef struct Point {
    int x, y;
} Point;

export enum Mode { MODE_OFF, MODE_ON };

export const int limit = 10;

int helper(int value) {
    return value;
}

export int twice(int value) {
    return helper(value) * 2;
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

`app.ccx` 写 `lib::helper(1)` 会报错 `module does not export identifier: helper`。`lib.ccx` 只导出了 `typedef` 名称 `Point`，没有导出 tag，因此 `struct lib::Point` 会报错 `module does not export structure tag`。

## 结构体布局的公开

布局公开后，导入方可以访问字段、复制对象、用 `{0}` 初始化，也可以调用该结构体的方法。以下写法公开布局：

- 导出具名结构体的定义，例如 `export struct Counter { int value; };`。这同时公开 tag。
- 导出命名本模块已完整定义的结构体的 `typedef`，例如 `export typedef struct Point Point;`。这只公开布局和 `typedef` 名称，不公开 tag。

公开布局时：

- 按值包含的字段类型及数组元素类型一并公开布局，包括匿名结构体和未导出的结构体。导入方因此可以访问嵌套字段，复制外层对象，或用 `{0}` 将其清零。
- 导入方仍不能用 tag 命名未导出的结构体。
- 经指针字段引用的结构体不随之公开。命名结构体指针的 `typedef` 也不公开其布局。
- 方法的导出随结构体布局。布局公开后，导入方即可调用方法，与 `impl` 块和导出声明在文件中的先后顺序无关。

只导出前置声明 `export struct Handle;` 可向导入方提供不透明类型。导入方可以保存和传递指针，访问字段时报错 `incomplete structure type`。

```ccx title="geo.ccx"
module example.geo;

struct Range {
    int low, high;
};

impl Range {
    int width(void) const {
        return self->high - self->low;
    }
}

export struct Box {
    struct Range x;
    struct {
        int depth;
    } extra;
};

export struct Handle;

struct Handle {
    int secret;
};

export struct Handle *open_handle(void) {
    static struct Handle handle = {7};
    return &handle;
}
```

```ccx title="user.ccx"
module example.user;
import example.geo as geo;

int main(void) {
    struct geo::Box box = {0};
    struct geo::Handle *handle = geo::open_handle();
    box.x.high = 5;
    box.extra.depth = 2;
    struct geo::Box copy = box;
    if (handle == 0)
        return 1;
    return copy.x.width() == 5 && copy.extra.depth == 2 ? 0 : 2;
}
```

`user.ccx` 可以调用 `Range` 的方法，因为 `Box` 按值包含 `Range` 并公开了它的布局。写 `struct geo::Range` 会报错 `module does not export structure tag`，访问 `handle->secret` 会报错 `incomplete structure type`。

## 构建根

使用构建清单时，构建从根选择可达的模块：

- `entry 模块名` 选择提供 `main` 的入口模块，`link 模块名` 将没有被入口导入的模块纳入构建。
- `entry` 和 `link` 均省略时，以清单中登记的全部模块为根。
- `test` 和 `test-source` 登记测试根，见[测试声明](/reference/tests/)。

清单的全部指令见[构建清单](/tools/build-manifest/)。

单个模块文件可以不写清单直接编译。此时：

- 模块只能导入 `target.layout` 和 `target.linux`。导入源码模块时报错，程序由多个模块组成时改用清单和 `ccx build`。
- 该模块是程序入口，`main` 是根。
- WebAssembly 没有程序入口，`main` 是普通私有函数，须由其他定义或 `--wasm-export` 引用，见 [WebAssembly](/targets/wasm/)。

## 私有定义的引用检查

模块中的私有函数、方法和对象必须从本次构建的根可达，否则报错。

- 根包括导出定义、C ABI 定义、选中的入口函数和显式点名的输出符号，例如 WebAssembly 的导出项。
- 检查沿调用、取地址、初始化器和 `sizeof` 等源码引用查找定义。
- 对象声明符与方法签名中的引用各自归属对应的定义。文件作用域的类型声明和静态断言也可以通过 `sizeof` 引用对象。
- 编译器按源码名称和位置列出所有不可达的定义，包括只互相引用的一组定义，然后报错 `private definition check failed`。

```ccx
module example.unused;

static int ping(int n);

static int pong(int n) {
    return n ? ping(n - 1) : 0;
}

static int ping(int n) {
    return n ? pong(n - 1) : 1;
}

static int table[4];

int main(void) {
    return 0;
}
```

```text
unused.ccx:5:1: unreferenced private definition: pong
unused.ccx:9:1: unreferenced private definition: ping
unused.ccx:13:1: unreferenced private definition: table
ccx: private definition check failed
```

`ping` 和 `pong` 互相调用，但都不能从 `main` 到达。在 `main` 中写 `return sizeof table == 16 ? 0 : 1;` 即可让 `table` 可达。

测试代码的引用另有规则：

- `#test` 函数和测试文件中文件作用域的类型声明可以引用测试辅助定义。
- 测试文件对被测模块私有定义的引用只用于测试。生产定义仍须从生产根可达。
- 有私有 `main` 的模块若作为程序入口，测试清单也须用 `entry 模块名` 选中它。否则 `main` 和仅由它引用的私有定义会报未引用。

生成 WebAssembly 模块对象时，可以用 `wasm-export` 将私有函数标记为引用根。持久缓存恢复模块的引用关系后，按当次清单重新检查。
