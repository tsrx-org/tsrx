# @tsrx/nvim-plugin

## 0.0.122

### Patch Changes

- [#1690](https://github.com/tsrx-org/tsrx/pull/1690)
  [`25fbe47`](https://github.com/tsrx-org/tsrx/commit/25fbe474beb047b3796a42b6669f2ccbd759a82d)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.34 when a project has no server of its own.

## 0.0.121

### Patch Changes

- [#1683](https://github.com/tsrx-org/tsrx/pull/1683)
  [`e8a8eeb`](https://github.com/tsrx-org/tsrx/commit/e8a8eebd8c2502bf91afeada6af7360a6cb1b7de)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.33 when a project has no server of its own.

## 0.0.120

### Patch Changes

- [#1675](https://github.com/tsrx-org/tsrx/pull/1675)
  [`3617026`](https://github.com/tsrx-org/tsrx/commit/3617026062bb60ca6c7776bf9ebc686ad50ebf7c)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.32 when a project has no server of its own.

## 0.0.119

### Patch Changes

- [#1670](https://github.com/tsrx-org/tsrx/pull/1670)
  [`7b4be56`](https://github.com/tsrx-org/tsrx/commit/7b4be56c3dc6fb747038f8be98ea33ba4f309089)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.31 when a project has no server of its own.

## 0.0.118

### Patch Changes

- [#1665](https://github.com/tsrx-org/tsrx/pull/1665)
  [`608ed4f`](https://github.com/tsrx-org/tsrx/commit/608ed4f0965997d4e153e7eb489f12eef7ee3073)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.30 when a project has no server of its own.

## 0.0.117

### Patch Changes

- [#1650](https://github.com/tsrx-org/tsrx/pull/1650)
  [`38f3130`](https://github.com/tsrx-org/tsrx/commit/38f31308dff3258c16d1ca333b43f22b88cac47b)
  Thanks [@trueadm](https://github.com/trueadm)! - The tree-sitter grammar parses
  `component` declarations and the render types `renders`, `renders?` and
  `renders*` ([#1648](https://github.com/tsrx-org/tsrx/issues/1648)), and the
  editor queries highlight them. `component` and `renders` stay names everywhere
  else.

  It also parses a union that starts with `|`, as Prettier prints long ones, and a
  destructured rest parameter (`...[first, second]: Pair`).

  After updating the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.

- [#1652](https://github.com/tsrx-org/tsrx/pull/1652)
  [`af34180`](https://github.com/tsrx-org/tsrx/commit/af341809ade1518b1e321e3bda6acc46e07e27c3)
  Thanks [@trueadm](https://github.com/trueadm)! - The tree-sitter grammar parses
  much more TypeScript, which used to leave error nodes that broke highlighting
  and folding around it:

  - optional calls (`f?.(x)`), sequences, `import.meta`, `f<T>` without a call,
    and assignments to elements (`[a[0], a[1]] = pair`);
  - conditional types with `infer`, mapped types, type predicates (`x is T`,
    `asserts x`), call signatures, labeled, optional and rest tuple members,
    `import('x')` types, and `const`, `in` and `out` type parameters;
  - `namespace`, `enum`, everything after `declare`, functions and methods without
    a body, `private` and other member modifiers, and `import x = require('x')`;
  - element names with hyphens or type arguments, and attribute strings that span
    lines.

  A `component` declaration right after a function or a class now parses too.

  Names of functions, classes, methods, calls and properties are highlighted as
  such. Before, the pattern for variables came later and won.

  After updating the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.

## 0.0.116

### Patch Changes

- [#1647](https://github.com/tsrx-org/tsrx/pull/1647)
  [`032c621`](https://github.com/tsrx-org/tsrx/commit/032c621722fe149a8387f8e15503e615d89c33f2)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.29 when a project has no server of its own.

## 0.0.115

### Patch Changes

- [#1627](https://github.com/tsrx-org/tsrx/pull/1627)
  [`3b1f089`](https://github.com/tsrx-org/tsrx/commit/3b1f089f18e9d46ab338189b0cb837045f1c30f2)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.28 when a project has no server of its own.

## 0.0.114

### Patch Changes

- [#1613](https://github.com/tsrx-org/tsrx/pull/1613)
  [`970b7cf`](https://github.com/tsrx-org/tsrx/commit/970b7cff9b33d2c2d02c2d867c62d0561348de05)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.26 when a project has no server of its own.

## 0.0.113

### Patch Changes

- [#1606](https://github.com/tsrx-org/tsrx/pull/1606)
  [`233da67`](https://github.com/tsrx-org/tsrx/commit/233da6714b7a8c083be5a255efb00400e91d0fbe)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.25 when a project has no server of its own.

## 0.0.112

### Patch Changes

- [#1599](https://github.com/tsrx-org/tsrx/pull/1599)
  [`6c6c7a8`](https://github.com/tsrx-org/tsrx/commit/6c6c7a819b8e19e175c55af7aaff6a52b0a12d7a)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.24 when a project has no server of its own.

## 0.0.111

### Patch Changes

- [#1592](https://github.com/tsrx-org/tsrx/pull/1592)
  [`6540dd2`](https://github.com/tsrx-org/tsrx/commit/6540dd2706a947350e83b5631b4c4a3284b5eefd)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.23 when a project has no server of its own.

## 0.0.110

### Patch Changes

- [#1586](https://github.com/tsrx-org/tsrx/pull/1586)
  [`b49af1d`](https://github.com/tsrx-org/tsrx/commit/b49af1d6fa85bda07b4a90dda9b5380e460153d0)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.22 when a project has no server of its own.

## 0.0.109

### Patch Changes

- [#1579](https://github.com/tsrx-org/tsrx/pull/1579)
  [`69afca9`](https://github.com/tsrx-org/tsrx/commit/69afca98df709efcf12668ad30bb3053c38d2550)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.21 when a project has no server of its own.

## 0.0.108

### Patch Changes

- [#1567](https://github.com/tsrx-org/tsrx/pull/1567)
  [`e41b225`](https://github.com/tsrx-org/tsrx/commit/e41b225ad6e78cd67e1de42154c9589ac5d66267)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.20 when a project has no server of its own.

## 0.0.107

### Patch Changes

- [#1559](https://github.com/tsrx-org/tsrx/pull/1559)
  [`6eb954c`](https://github.com/tsrx-org/tsrx/commit/6eb954cb2caaeb12a868dbed7cd252533fbe5241)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.19 when a project has no server of its own.

## 0.0.106

### Patch Changes

- [#1549](https://github.com/tsrx-org/tsrx/pull/1549)
  [`0836c3a`](https://github.com/tsrx-org/tsrx/commit/0836c3ac3365786a54178d522d3ed13ada16c476)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.18 when a project has no server of its own.

## 0.0.105

### Patch Changes

- [#1541](https://github.com/tsrx-org/tsrx/pull/1541)
  [`cdac591`](https://github.com/tsrx-org/tsrx/commit/cdac5910f86f3cc6f2b92fa7bab4445674e93c46)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.17 when a project has no server of its own.

## 0.0.104

### Patch Changes

- [#1535](https://github.com/tsrx-org/tsrx/pull/1535)
  [`3cdf48f`](https://github.com/tsrx-org/tsrx/commit/3cdf48ff4a4f2bdc10d7154a790c9c5aa721e4fd)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now reads a private name the way it reads any other name: with a Unicode escape
  (`#\u0061b`, `#c\u{64}`) or a letter outside ASCII (`#é`), as
  tree-sitter-javascript and TypeScript do. `class C { #\u0061b = 1; }` is a field
  named `#\u0061b`, where the `#` became an `ERROR` and the rest (`\u0061b = 1`) a
  public field.

## 0.0.103

### Patch Changes

- [#1519](https://github.com/tsrx-org/tsrx/pull/1519)
  [`bec8867`](https://github.com/tsrx-org/tsrx/commit/bec886734b1a15a7658ef8960551c10e4b549cad)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.16 when a project has no server of its own.

## 0.0.102

### Patch Changes

- [#1515](https://github.com/tsrx-org/tsrx/pull/1515)
  [`5ff06ba`](https://github.com/tsrx-org/tsrx/commit/5ff06baaf9e216dda90db5519d5d570fe017dc88)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now reads a Unicode escape in a name (`\u0061`, `\u{61}`), as
  tree-sitter-javascript and TypeScript do. A tag in children whose name starts
  with one (`<\u0049nner n={5} />`), which the scanner opens as a tag since the
  compiler reads one there, is now a `jsx_self_closing_element` with its name and
  attributes, where it was an `ERROR` node. So is a declaration's name written
  with an escape (`const \u0061 = 1;`).

## 0.0.101

### Patch Changes

- [#1498](https://github.com/tsrx-org/tsrx/pull/1498)
  [`afd2ea3`](https://github.com/tsrx-org/tsrx/commit/afd2ea3ccd44cd55129208f99e483de9dfdc2dd5)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.15 when a project has no server of its own.

## 0.0.100

### Patch Changes

- [#1496](https://github.com/tsrx-org/tsrx/pull/1496)
  [`e679ea7`](https://github.com/tsrx-org/tsrx/commit/e679ea723e75673a6b4c8224687ea3524344d31b)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now ends text at a `<` before a Unicode escape for a character a name can start
  with (`<\u0049nner />`), as the compiler does, and before a letter outside
  ASCII, as its other name checks read one (`iswalpha`). Before, the `<` and what
  follows it were text. A braced escape (`<\u{49}`) is still text, so that its `{`
  still starts an expression when the escape doesn't spell a name's start.

## 0.0.99

### Patch Changes

- [#1494](https://github.com/tsrx-org/tsrx/pull/1494)
  [`1ac5e39`](https://github.com/tsrx-org/tsrx/commit/1ac5e3995ff201ee9f90003c80d85fabc12c56f7)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.14 when a project has no server of its own.

## 0.0.98

### Patch Changes

- [#1484](https://github.com/tsrx-org/tsrx/pull/1484)
  [`6369e11`](https://github.com/tsrx-org/tsrx/commit/6369e11293a2e59d714e5e263c850d6f125dee2a)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.13 when a project has no server of its own.

## 0.0.97

### Patch Changes

- [#1474](https://github.com/tsrx-org/tsrx/pull/1474)
  [`a209a77`](https://github.com/tsrx-org/tsrx/commit/a209a770a62ea21d21c3b4c004ba44f4515d5164)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.12 when a project has no server of its own.

## 0.0.96

### Patch Changes

- [#1436](https://github.com/tsrx-org/tsrx/pull/1436)
  [`da69d8d`](https://github.com/tsrx-org/tsrx/commit/da69d8d6c983ddec7ae7aed6f0d8cf8b01e7f50f)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.11 when a project has no server of its own.

## 0.0.95

### Patch Changes

- [#1432](https://github.com/tsrx-org/tsrx/pull/1432)
  [`a18d47d`](https://github.com/tsrx-org/tsrx/commit/a18d47d1f9ed5ce66c0be44c0f26c44750a040ec)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.10 when a project has no server of its own.

## 0.0.94

### Patch Changes

- [#1426](https://github.com/tsrx-org/tsrx/pull/1426)
  [`9f1bb1b`](https://github.com/tsrx-org/tsrx/commit/9f1bb1bf6bf59b0cec67378c777e240c78f672a4)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.9 when a project has no server of its own.

## 0.0.93

### Patch Changes

- [#1417](https://github.com/tsrx-org/tsrx/pull/1417)
  [`9aa5c67`](https://github.com/tsrx-org/tsrx/commit/9aa5c675972a5a67014b9f40b95490f04779c6e9)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.8 when a project has no server of its own.

## 0.0.92

### Patch Changes

- [#1410](https://github.com/tsrx-org/tsrx/pull/1410)
  [`f4819de`](https://github.com/tsrx-org/tsrx/commit/f4819de8156daaeee958f3ce5a1f1d1cac972ed3)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.7 when a project has no server of its own.

## 0.0.91

### Patch Changes

- [#1396](https://github.com/tsrx-org/tsrx/pull/1396)
  [`9f14718`](https://github.com/tsrx-org/tsrx/commit/9f14718166e28f5f2f7dd514781eb0d0fcc0f880)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.6 when a project has no server of its own.

## 0.0.90

### Patch Changes

- [#1385](https://github.com/tsrx-org/tsrx/pull/1385)
  [`af5372b`](https://github.com/tsrx-org/tsrx/commit/af5372ba41dd1c22daaf8579273d2b16e72d7a66)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.5 when a project has no server of its own.

## 0.0.89

### Patch Changes

- [#1375](https://github.com/tsrx-org/tsrx/pull/1375)
  [`0781a58`](https://github.com/tsrx-org/tsrx/commit/0781a58cc86626bbb26567ccee45647052364752)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.4 when a project has no server of its own.

## 0.0.88

### Patch Changes

- [#1373](https://github.com/tsrx-org/tsrx/pull/1373)
  [`379996e`](https://github.com/tsrx-org/tsrx/commit/379996ec88ad65c61829d5649ffae941d4e9dbad)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.3 when a project has no server of its own.

## 0.0.87

### Patch Changes

- [#1364](https://github.com/tsrx-org/tsrx/pull/1364)
  [`1daddfb`](https://github.com/tsrx-org/tsrx/commit/1daddfbc6d1247467207a77eb57509b0f3092577)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.2 when a project has no server of its own.

## 0.0.86

### Patch Changes

- [#1360](https://github.com/tsrx-org/tsrx/pull/1360)
  [`1a8832f`](https://github.com/tsrx-org/tsrx/commit/1a8832fb0b31df5764bef49aff2cc4be731236cb)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.1 when a project has no server of its own.

## 0.0.85

### Patch Changes

- [#1319](https://github.com/tsrx-org/tsrx/pull/1319)
  [`ff67a15`](https://github.com/tsrx-org/tsrx/commit/ff67a1505986a9feafa8aa8c447ffc3293348224)
  Thanks [@github-actions](https://github.com/apps/github-actions)! - Install
  `@tsrx/language-server` 0.7.0 when a project has no server of its own.

## 0.0.84

### Patch Changes

- [#1104](https://github.com/tsrx-org/tsrx/pull/1104)
  [`a283f9d`](https://github.com/tsrx-org/tsrx/commit/a283f9d49654d6a954539fcfe297f54d9b712a31)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now ends a `<script>` body where the compiler does, at `</script` followed by
  optional whitespace (a line break included) and `>`. Before, `</script >` was
  not seen as the closing tag and the script body parsed with errors. It also
  parses `using` and `await using` declarations (`using_declaration`), in
  statements, template scopes, `for…of` heads and `@for` heads, and highlights
  `using` as a declaration keyword. Before, they were parse errors. `using` as a
  variable name (`using(x)`, `using.dispose()`) parses as before. After updating
  the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.

- [#1180](https://github.com/tsrx-org/tsrx/pull/1180)
  [`985dbfd`](https://github.com/tsrx-org/tsrx/commit/985dbfd446b91c1fffb45b18a3ac5400d82bf137)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now ends a `<style>` body where the compiler does, at `</style` followed by
  optional whitespace (a line break included) and `>`, as it already did for
  `<script>`. Before, `</style >` was not seen as the closing tag and the file
  parsed as an error from the start.

  It also parses more TypeScript expressions as tree-sitter-typescript does:

  - A generic arrow function (`<T,>(x: T) => x`, `<T extends U>(x: T) => x`,
    `async <T, U = T>(x: T): U => x`) is an `arrow_function` with
    `type_parameters`. Before, the whole statement and the lines after it were an
    error.
  - A call with type arguments (`useState<Item[]>([])`, `obj.method<A, B>(x)`,
    ``sql<Row>`…` ``) is a `call_expression` with `type_arguments`, and its callee
    is highlighted as a function. Before, it was read as `<` and `>` comparisons,
    and `useState<Item[]>([])` had a missing-node error.
  - `value as T[]` and `value satisfies T[]` keep the `[]` in the type
    (`array_type`). Before, they were read as indexing `value as T`, with a
    missing-node error.

  After updating the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.

- [#1221](https://github.com/tsrx-org/tsrx/pull/1221)
  [`d43aac0`](https://github.com/tsrx-org/tsrx/commit/d43aac0e58a555426606c3f7caff38f94b3ed9f8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The tree-sitter grammar
  now parses more TypeScript expressions and types as TypeScript does:

  - A call with type arguments on a parenthesized or `new` callee (`(f)<T>(x)`,
    `new Foo()<T>(x)`) is a `call_expression` with `type_arguments`. Before, it
    was read as `<` and `>` comparisons.
  - A union or intersection type after `as` or `satisfies`
    (`el as HTMLInputElement | null`, `x satisfies A | B[]`, `x as A & B[]`) is
    read whole, as a `union_type` or `intersection_type`. Before, it was read as a
    `|` or `&` operator applied to `x as A`, and `B[]` had a missing-node error.
  - Negative number literal types (`0 | -1`), template literal types
    (`` `id-${number}` ``, a `template_literal_type` with `template_type`
    substitutions) and constructor types (`new (a: A) => B`,
    `abstract new () => T`, a `constructor_type`) parse. Before, they were errors.

  In Neovim, the `|` of a union type, the `&` of an intersection type and the `-`
  of a negative literal type are highlighted as operators, and a template literal
  type as a string. After updating the Neovim plugin, rebuild the parser with
  `:TSInstall! tsrx`.

## 0.0.83

### Patch Changes

- [#1060](https://github.com/tsrx-org/tsrx/pull/1060)
  [`bc439e9`](https://github.com/tsrx-org/tsrx/commit/bc439e9da1c6eeedb9fa75b389bbdc7e6a703550)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The tree-sitter grammar
  parses `<style>` and `<script>` blocks wherever an expression can go, including
  the parenthesized form the formatter writes for an assigned theme, and CSS that
  contains `<`. It also parses indexed access types, `typeof` and `keyof` in
  types, `readonly` array types, holes in arrays, typed `@catch` parameters,
  template string escapes, and JSX text with `<`, `@` or a leading `-`
  ([#1057](https://github.com/tsrx-org/tsrx/pull/1057)). `keyof` is highlighted as
  a keyword. After updating the plugin, rebuild the parser with
  `:TSInstall! tsrx`.
