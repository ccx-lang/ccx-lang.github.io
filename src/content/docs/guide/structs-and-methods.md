---
title: 结构体与方法
description: 用 `impl` 为结构体添加方法，理解接收者、`self` 和 `const` 方法。
sidebar:
  label: 3. 结构体与方法
sources:
  - LANGUAGE.md#函数与结构体方法
  - LANGUAGE.md#impl-块
  - LANGUAGE.md#结构体内声明与-tagname
sourceCommit: befacc2
---

CCX 给结构体加了方法，但没有类、继承和虚派发。方法就是「首个参数是接收者」的普通函数，调用点由编译器补上那个参数。布局、初始化和复制都只处理字段，方法不占空间。

## `impl` 块与 `self`

在文件作用域用 `impl` 块给本模块的结构体加方法：

```ccx title="methods.ccx"
module example.methods;

struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }

    int get(void) const {
        return self->value;
    }

    int doubled(void) const {
        return self->get() * 2;
    }
}

int main(void) {
    struct Counter counter = {20};
    counter.add(1);
    const struct Counter *view = &counter;
    if (view->get() != 21)
        return 1;
    return view->doubled() == 42 ? 0 : 2;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe methods.ccx -o methods
./methods; echo $?    # 0
```

规则：

- 结构体定义须出现在 `impl` 块之前，而且必须是本模块完整定义的具名结构体。联合体、前置声明和别的模块的结构体都不能加方法。
- `self` 是编译器提供的首个参数，普通方法里是 `struct Counter *`，所以写 `self->value`。参数列表里只写调用者实际要传的参数，`self` 由编译器补上。
- 尾置 `const` 的方法里 `self` 是 `const struct Counter *`，不能通过它改字段。只读方法都该加 `const`，这样才能在 `const` 对象和指针上调用。
- 同一个块内先登记所有签名再分析函数体，所以块内方法可以互相调用，`doubled` 调 `get` 与书写顺序无关。分成多个块时按文件顺序，后面的块对前面的不可见。
- `impl` 块和块内方法都不能写 `export`、`static`、`extern "C"`。方法的可见性随结构体布局，布局公开后导入方就能调用，见[模块](/guide/modules/)。

## 两种调用，接收者只求值一次

- `obj.f(x)`：按 `obj` 的静态类型查找方法，把它的地址作为首个实参。
- `ptr->f(x)`：直接传指针。

两种写法都**只对接收者求值一次**，其他实参仍按 C 的规则求值。这一点在接收者是带副作用的表达式时很关键：

```ccx title="receiver.ccx"
module example.receiver;

struct Counter {
    int value;
};

impl Counter {
    int bump(void) {
        self->value += 1;
        return self->value;
    }
}

static int calls;

static struct Counter *pick(struct Counter *c) {
    calls++;
    return c;
}

int main(void) {
    struct Counter counter = {20};
    pick(&counter)->bump();
    if (calls != 1 || counter.value != 21)
        return 1;
    return 0;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe receiver.ccx -o receiver
./receiver; echo $?    # 0
```

`pick` 只被调用一次。换成 C 里手写的宏 `#define BUMP(p) ((p)->value += 1)`，`BUMP(pick(&counter))` 就会求值两次——方法调用没有这个陷阱。

**函数返回值不是左值。**在返回值、以及结构体类型的 `?:`、赋值、逗号表达式结果上调用方法时，方法作用于临时副本，不改原对象。所以也可以对 `const` 对象的副本调用非 `const` 方法：

```ccx
int from_temp = make(1).bump();          // 得到 2，临时对象被改
int from_copy = (1 ? fixed : fixed).bump();  // 得到 11，fixed 仍是 10
```

完整规则见[方法调用](/reference/functions/#方法调用)。

## 组合与布局

用普通字段把结构体组合起来，字段路径可以直接调方法。没有继承：

```ccx title="composition.ccx"
module example.composition;

struct Op {
    int bias;
};

impl Op {
    int run(int x) const {
        return x + self->bias;
    }
}

struct Pipeline {
    struct Op first;
    struct Op second;
};

static_assert(sizeof(struct Op) == sizeof(int));
static_assert(sizeof(struct Pipeline) == 2 * sizeof(int));

int main(void) {
    struct Pipeline pipeline = {{1}, {2}};
    return pipeline.first.run(3) + pipeline.second.run(3) == 9 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe composition.ccx -o composition
./composition; echo $?    # 0
```

两条 `static_assert` 就是「方法不占空间」的证明：加了方法的 `struct Op` 仍然只有一个 `int` 那么大。布局、`{0}` 初始化和整体复制都只看字段。

字段和方法共享成员名，同名会报错 `duplicate structure member`。函数指针字段仍按普通 C 间接调用，只接收显式写出的实参——它不是方法，不会自动补接收者。需要把方法当回调传递时，写一个普通包装函数取它的地址。

## 结构体内声明与 `Tag::name`

还有一种兼容写法：在结构体里声明方法，在文件作用域用 `Tag::name` 定义。

```ccx title="tagname.ccx"
module example.tagname;

struct Counter {
    int value;
    int get(void) const;
    void set(struct Counter *self, int value);
};

int Counter::get(void) const {
    return self->value;
}

void Counter::set(struct Counter *self, int value) {
    self->value = value;
}

int main(void) {
    struct Counter counter = {0};
    counter.set(42);
    return counter.get() == 42 ? 0 : 1;
}
```

```sh
ccx --target=aarch64-macos-lp64 --emit=exe tagname.ccx -o tagname
./tagname; echo $?    # 0
```

- 首个参数可以显式写成名为 `self` 的结构体指针（如 `set`），也可以省略（如 `get`），语义与 `impl` 相同。
- 定义须与声明匹配，没有对应声明时报错 `method definition has no matching declaration`。
- `Tag::name` 定义同样不能加 `export`、`static`、`extern "C"`。

新代码用 `impl` 更集中；这种写法主要用于把方法声明摆在结构体里当接口看。

## 常见报错

下面每条都实测过：

| 写法 | 报错 |
| --- | --- |
| 在 `const` 对象上调用非 `const` 方法 | `discarded const qualifier` |
| 只写 `counter.get` 不调用 | `method must be called: get` |
| 把参数命名为 `self` | `method parameter conflicts with self` |
| `export impl Counter { ... }` | `member method linkage follows its structure` |
| 方法名与字段同名 | `duplicate structure member: value` |

## 当前限制

- 含 `heap` 或 `weak heap` 字段的结构体（受管结构体）暂不支持方法，报 `methods on managed structures are not supported yet`。
- 在堆元素上调用方法报错 `method cannot borrow a heap element yet`。
- 没有继承、虚函数和运算符重载。

这些限制的现状见[受管堆与借用](/reference/heap/#首版限制)与[路线图](/project/roadmap/)。

## 下一步

- [堆内存与借用](/guide/heap/)：`heap`、`weak heap`、`span` 与 `foreach`。
- [模块](/guide/modules/)：方法跨模块可见的条件。
