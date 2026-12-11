---
title: 函数与结构体方法
description: 函数原型、定义与调用、受管形参与返回值、程序入口，以及 impl 块、接收者、方法调用和 Tag::name 兼容写法。
sources:
  - LANGUAGE.md#函数与结构体方法
  - LANGUAGE.md#impl-块
  - LANGUAGE.md#结构体内声明与-tagname
  - LANGUAGE.md#受管堆与借用
  - MEMORY_PRIMITIVES_DESIGN.md#访问与生命周期
  - src/c.ccx
  - src/code.ccx
sourceCommit: befacc2
---

本页规定普通函数的原型、定义、调用、`span` 形参与受管返回值和程序入口，以及结构体方法：`impl` 块、接收者 `self`、点调用与箭头调用，以及结构体内声明加 `Tag::name` 定义的兼容写法。

## 函数原型与定义

- 普通函数使用 C 风格的原型与定义。参数列表写 `(void)` 或 `()` 均表示零个参数。
- `void` 只能作为唯一的参数，否则报错 `void must be the only parameter`。
- 有参数的定义须给出每个参数的名称，否则报错 `parameter name required in definition`。声明中的参数名可以省略。
- 函数最多 32 个参数。函数参数中的数组类型调整为指针。
- 函数可以先声明后定义。同一函数的各处声明须使用相同的参数类型和返回类型。重复定义报错 `duplicate C function definition`。
- 同一模块中，一个名称不能同时表示函数和文件作用域对象，否则报错 `symbol is both a function and a global object`。
- 非 `void` 函数的控制流不能到达函数体末尾，否则报错 `control reaches end of non-void function`。程序入口 `main` 例外，到达末尾时返回 0。调用 [`#attr[noreturn]`](/reference/attributes/#函数属性) 函数或执行 [`unreachable()`](/reference/attributes/#unreachable) 后的位置不可达。
- 函数属性写在完整的函数声明或定义之前，见[属性与内建](/reference/attributes/#函数属性)。

## 调用

- 调用依据原型检查参数个数与类型。实参多于或少于形参时报错 `too many function arguments` 或 `too few function arguments`。
- 每个实参按[隐式转换](/reference/types/#隐式转换)转换为形参类型。结构体实参须与形参是同一结构体类型。`span` 形参接受数组、具名的堆所有者或视图，见 [`span` 借用](/reference/heap/#span-借用)。
- 实参的求值顺序沿用 C 的规则。
- 函数指针使用对应的原型间接调用。
- 结构体可以按值传递和返回。受管结构体只能返回，不能按值传递。

## 受管形参与返回值

- 形参可以是 `span T` 或 `span const T`。调用期间借用实参，调用方保留所有权，借用在调用返回时结束。
- 返回类型可以是 `heap T`、`weak heap T` 或受管结构体。返回具名所有者时转交当前引用。
- `heap T`、`weak heap T` 和受管结构体不能作形参，报错 `managed owners cannot be parameters`。
- 带 `span` 形参或受管返回值的函数采用 CCX 模块接口，只能直接调用，不能形成函数指针，也不能声明为 `extern "C"`。

完整规则见[函数接口](/reference/heap/#函数接口)和[返回拥有型引用](/reference/heap/#返回拥有型引用)。

## 程序入口

- 可执行入口使用 `int main(void)` 或 `int main(int argc, char **argv)`。
- 入口模块中的 `main` 是私有定义，作为构建根。它不需要 `export`，也不能用 `extern "C"` 声明，否则报错 `module entry must be selected by the build manifest`。
- 使用清单时，用 `entry 模块名` 选择入口模块。单个模块文件直接编译时，该模块就是入口，见[模块与名称](/reference/modules/#构建根)。

```ccx
module example.entry;

static int fact(int n) {
    return n <= 1 ? 1 : n * fact(n - 1);
}

int main(int argc, char **argv) {
    int (*compute)(int) = fact;
    if (argc < 1 || argv[0] == 0)
        return 1;
    return compute(5) == 120 ? 0 : 2;
}
```

## `impl` 块

```text
impl-block  = "impl" identifier "{" { impl-method } "}" ;
impl-method = function-signature [ "const" ] compound-statement ;
```

- 模块可以在文件作用域给本模块已完整定义的具名结构体添加一个或多个 `impl` 块。结构体定义须出现在 `impl` 块之前。
- 联合体、未完整定义的结构体和其他模块的结构体不能添加方法，分别报错 `impl requires a defined structure tag` 和 `impl requires a structure owned by this module`。
- 受管结构体暂不支持方法，报错 `methods on managed structures are not supported yet`。在堆元素上调用方法报错 `method cannot borrow a heap element yet`。
- 每个方法在块中同时声明与定义。
- 同一个块先登记所有签名，再分析方法体，因此块内方法可以互相调用。分开的块遵循文件声明顺序，后一个块的方法对前一个块不可见。
- `impl` 块前不能写 `export`，否则报错 `member method linkage follows its structure`。块中的方法不能写 `export`、`static`、`extern "C"` 等说明或函数属性，这些写法是语法错误。
- 方法的导出随结构体布局。布局按[模块与名称](/reference/modules/#结构体布局的公开)的规则公开后，导入方即可调用该结构体的方法，与 `impl` 块和导出声明的先后顺序无关。

## 接收者 `self`

- `self` 是编译器在方法中提供的首个参数。普通方法中的 `self` 为 `struct Tag *`，尾置 `const` 的方法中为 `const struct Tag *`。
- 在 `impl` 中只列出调用者实际写出的参数，`self` 为方法保留。参数名写成 `self` 时报错 `method parameter conflicts with self`。
- `const` 方法不能通过 `self` 修改字段。

```ccx
module example.counter;

struct Counter {
    int value;
};

impl Counter {
    void add(int delta) {
        self->value += delta;
    }

    int twice(void) const {
        return self->get() * 2;
    }

    int get(void) const {
        return self->value;
    }
}

int main(void) {
    struct Counter counter = {20};
    counter.add(1);
    const struct Counter *view = &counter;
    return view->twice() == 42 ? 0 : 1;
}
```

## 方法调用

- `obj.f(x)` 通过 `obj` 的静态类型查找方法，把可取地址的对象地址作为首个实参。`ptr->f(x)` 直接传入指针。
- 接收者只求值一次，其他实参仍按 C 的求值规则处理。
- 方法必须被调用。只写 `obj.f` 而不调用时报错 `method must be called`。
- 在 `const` 对象上调用非 `const` 方法会丢弃限定符，报错 `discarded const qualifier`。
- 函数返回值，以及结构体类型的 `?:`、赋值和逗号表达式结果，都不是左值。在这类接收者上调用方法时，方法作用于临时副本，不修改原对象，因此也可以对 `const` 对象的副本调用非 `const` 方法。

```ccx
module example.receivers;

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

static struct Counter make(int value) {
    struct Counter c = {value};
    return c;
}

int main(void) {
    const struct Counter fixed = {10};
    struct Counter other = {20};
    pick(&other)->bump();
    int a = make(1).bump();
    int b = (1 ? fixed : other).bump();
    if (calls != 1 || other.value != 21)
        return 1;
    return a == 2 && b == 11 && fixed.value == 10 ? 0 : 2;
}
```

## 成员名与组合

- 字段和方法共享成员名。同名的字段或方法报错 `duplicate structure member`。
- 每个方法名只有一个签名。
- 函数指针字段依照普通 C 间接调用，只接收显式实参。
- 数据布局、初始化和复制只处理字段，方法不占空间。
- 用 `meter.counter.add(42)` 这类字段路径组合类型。语言提供静态调用，没有继承与虚派发。
- 需要把方法作为回调传递时，用普通包装函数形成函数指针。

```ccx
module example.composition;

struct Op {
    int (*apply)(int);
    int bias;
};

impl Op {
    int run(int x) const {
        return self->apply(x) + self->bias;
    }
}

struct Pipeline {
    struct Op first;
};

static int twice(int x) {
    return 2 * x;
}

static int run_op(const struct Op *op, int x) {
    return op->run(x);
}

int main(void) {
    struct Pipeline pipeline = {{twice, 1}};
    int (*callback)(const struct Op *, int) = run_op;
    if (pipeline.first.apply(3) != 6)
        return 1;
    return pipeline.first.run(3) == 7 && callback(&pipeline.first, 1) == 3 ? 0 : 2;
}
```

## 结构体内声明与 `Tag::name`

兼容写法在具名结构体中声明方法，在文件作用域用 `Tag::name` 提供匹配的定义。

- 首个参数可以写成名为 `self` 的结构体指针，也可以省略。尾置 `const` 声明只读接收者，规则与 `impl` 相同。
- 定义须与结构体中的声明一致。没有对应声明时报错 `method definition has no matching declaration`。
- 只有具名结构体可以声明方法。联合体和匿名结构体中的方法声明报错 `member methods require a named structure`。
- `Tag::name` 定义不能加 `export`、`static` 或 `extern "C"`，否则报错 `member method linkage follows its structure`。方法的可见性随结构体布局。

```ccx
module example.counter_decl;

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
