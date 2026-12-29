# @tsrx/eslint-plugin

## 0.7.34

### Patch Changes

- [#1686](https://github.com/tsrx-org/tsrx/pull/1686)
  [`0250d8c`](https://github.com/tsrx-org/tsrx/commit/0250d8c702b786653c07524dcfe051e92da63aaf)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Lint files with
  `component` declarations and `renders` types, which ESLint refused with
  `This target doesn't compile 'component' declarations yet`:

  ```tsrx
  export component AccountHeader(
    name: string,
    'aria-label' as label?: string,
  ) renders Header @{
    <Header title={name} />
  }
  ```

  Rules read a component as the function it compiles to, so the rules for
  functions cover it. Here `no-unused-vars` reports `label`. The errors for
  component declarations and `renders` types, such as a name in lowercase, are
  parse errors.

  In `@tsrx/eslint-plugin`, `tsrx/require-statement-container-body` reports a
  component body that needs `@{ ... }`. The suggestion of `tsrx/no-unused-vars`
  removes the whole parameter, and its `ignoreRestSiblings` option allows an
  unused one before `...rest`.

- Updated dependencies
  [[`0250d8c`](https://github.com/tsrx-org/tsrx/commit/0250d8c702b786653c07524dcfe051e92da63aaf)]:
  - @tsrx/eslint-parser@0.7.34

## 0.7.33

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.33

## 0.7.32

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.32

## 0.7.31

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.31

## 0.7.30

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.30

## 0.7.29

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.29

## 0.7.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.28

## 0.7.27

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.27

## 0.7.26

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.26

## 0.7.25

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.25

## 0.7.24

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.24

## 0.7.23

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.23

## 0.7.22

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.22

## 0.7.21

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.21

## 0.7.20

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.20

## 0.7.19

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.19

## 0.7.18

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.18

## 0.7.17

### Patch Changes

- Updated dependencies
  [[`3331fc2`](https://github.com/tsrx-org/tsrx/commit/3331fc278e5e606a82cefdb956809a742cc23f74),
  [`9f1b43d`](https://github.com/tsrx-org/tsrx/commit/9f1b43d66c2d37e5f8ec2633c9ed22e1835943c8)]:
  - @tsrx/eslint-parser@0.7.17

## 0.7.16

### Patch Changes

- Updated dependencies
  [[`b721193`](https://github.com/tsrx-org/tsrx/commit/b7211934e8774fa49a0d969a08a261bbf1d71d0b)]:
  - @tsrx/eslint-parser@0.7.16

## 0.7.15

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.15

## 0.7.14

### Patch Changes

- Updated dependencies
  [[`e75d581`](https://github.com/tsrx-org/tsrx/commit/e75d581a055287586532f674edc110d7041f3d6c),
  [`822c103`](https://github.com/tsrx-org/tsrx/commit/822c103329a33d8c5d6631baabe809a662725919)]:
  - @tsrx/eslint-parser@0.7.14

## 0.7.13

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.13

## 0.7.12

### Patch Changes

- Updated dependencies
  [[`b6a8d06`](https://github.com/tsrx-org/tsrx/commit/b6a8d060582e4b8ff952beec13b13e9229108cb2)]:
  - @tsrx/eslint-parser@0.7.12

## 0.7.11

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.11

## 0.7.10

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.10

## 0.7.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.9

## 0.7.8

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.8

## 0.7.7

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.7

## 0.7.6

### Patch Changes

- [#1387](https://github.com/tsrx-org/tsrx/pull/1387)
  [`bc153b5`](https://github.com/tsrx-org/tsrx/commit/bc153b5360c5836e97b3c7930a846727b6a5ab86)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Add
  `tsrx/no-useless-assignment`, ESLint's `no-useless-assignment` with the blocks
  of a `@try` as alternatives
  ([#1289](https://github.com/tsrx-org/tsrx/issues/1289)). Code path analysis runs
  the blocks one after another, so the core rule reported a value that the body
  overwrites though `@pending` or the `@catch` reads it, or a value the body
  assigns and the `@catch` assigns again, which the code after the `@try` reads
  when the `@catch` doesn't render. The compiled output runs the blocks in
  callbacks, and the `@catch` or `@pending` can render without the blocks before
  them. The TSRX rule drops a report of the core rule only when letting each
  block, and the code after the `@try`, also start from the start of the `@try` or
  from the end of any block before it makes the value used; it reports nothing the
  core rule doesn't, and in a file without `@try` it is the core rule. It keeps
  the core rule's answers for a `@try` whose body or `@pending` awaits or yields,
  and for a `@try` where code path analysis follows more than one path at once, as
  in a `finally` block that a `throw` or a `return` can enter, and for a `@try`
  where code path analysis goes on to code that doesn't follow it (a `@switch` arm
  before the last, or the last when an earlier arm assigns; the body of a `@for`
  with `@empty`, or `@empty` when the loop assigns; an attribute value; a `@for`'s
  index or key; a destructuring default), and still reports a value read only in a
  block that code path analysis holds unreachable, such as a `@catch` after a body
  that throws, or only in a block that runs again after a later one, such as the
  body after `reset()`. The added starts mix two orders, the code after a `@try`
  running before its blocks (React, Preact, Hono) or after them (Solid, Vue), so
  the rule can drop a report that holds on every target: across two `@try`s on one
  path (siblings, or one inside another's block), and with one `@try` when the
  body assigns a value before anything that can throw, the `@catch` reads the
  value from before the `@try`, and either the code after the `@try` assigns it
  again on every path or nothing renders the `@try`; and when an element after the
  `@try` reads the value in an attribute and assigns it in its children, since
  Solid and Vue set attributes after children. When a block always ends in a
  `throw`, the rule adds no starts for that `@try`. On Hono, a `@pending` that
  neither awaits nor yields runs in the component, before the body and the code
  after the `@try`; the rule doesn't know the target, so it can drop the report of
  a value such a `@pending` overwrites.

  On ESLint 10, whose `js.configs.recommended` turns on `no-useless-assignment`,
  `tsrx.configs.js` turns it off for `.tsrx` files and turns on
  `tsrx/no-useless-assignment` at `error`. On ESLint 9 the `js` configuration is
  unchanged; if you turn on `no-useless-assignment` there, use
  `tsrx/no-useless-assignment` for `.tsrx` files instead.

- Updated dependencies
  [[`7394c52`](https://github.com/tsrx-org/tsrx/commit/7394c52be324f0cd211efaca79ae05d56cd106d8)]:
  - @tsrx/eslint-parser@0.7.6

## 0.7.5

### Patch Changes

- [#1380](https://github.com/tsrx-org/tsrx/pull/1380)
  [`8bf8491`](https://github.com/tsrx-org/tsrx/commit/8bf849183caacdf7ac2e1ae0f025b304869c1e3f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - `tsrx/no-unreachable`
  no longer reports the `@pending` and `@catch` blocks of a `@try` whose body
  throws, or the code after a `@try` whose blocks throw
  ([#1289](https://github.com/tsrx-org/tsrx/issues/1289)). The compiled output
  runs the body, `@pending` and `@catch` in callbacks of the `@try`'s boundaries,
  and the component goes on past the `@try`, so all of them are reached whenever
  the `@try` is. A body or `@pending` that awaits or yields runs in the component
  instead, `@pending` first, where a throw leaves it: when such a block doesn't
  reach its end, the rule reports the `@catch` and the code after the `@try`, as
  core `no-unreachable` does. Hono also runs a `@pending` that neither awaits nor
  yields in the component; the rule doesn't know the target, so on Hono it doesn't
  report the code after a `@try` when such a `@pending` throws. Inside these
  blocks it still reports code after a `throw`, `return`, `break` or `continue`,
  as it does in a `@switch` arm.

  It also follows a revived path out of an endless loop or a `try` statement it is
  in: the code after the loop is reported, and a `catch` or `finally` block that a
  `throw` in the path reaches is not, while a `try` statement around a `catch`
  that takes the throw doesn't get it. Before, a `@switch` arm revived inside an
  endless loop made the code after the loop reachable.

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.5

## 0.7.4

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.3

## 0.7.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.7.2

## 0.7.1

### Patch Changes

- Updated dependencies
  [[`7e4aaf0`](https://github.com/tsrx-org/tsrx/commit/7e4aaf007deda3af77f24a7daf38ba196802c5d1),
  [`760f9fe`](https://github.com/tsrx-org/tsrx/commit/760f9fe5bc5bf51b8eec56743da154f88160a08a)]:
  - @tsrx/eslint-parser@0.7.1

## 0.7.0

### Patch Changes

- [#1093](https://github.com/tsrx-org/tsrx/pull/1093)
  [`d5015d2`](https://github.com/tsrx-org/tsrx/commit/d5015d25b33980d0509ecccf04a341081fee70db)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - ESLint no longer
  crashes on a `.tsrx` file that uses `@switch`
  ([#913](https://github.com/tsrx-org/tsrx/issues/913)). The ESLint parser now
  gives ESLint the file's comments and tokens, so `eslint-disable` and other
  directive comments apply in `.tsrx` files
  ([#454](https://github.com/tsrx-org/tsrx/issues/454)), and rules that read
  tokens work: `no-unused-vars` reports an unused function parameter instead of
  crashing ([#228](https://github.com/tsrx-org/tsrx/issues/228)).
  `template-curly-spacing` and `indent` no longer crash on template literals and
  JSX children.

  Give ESLint the loop of a `@for` as a real `ForOfStatement`, `ForInStatement` or
  `ForStatement`, in a new `loop` field of the `JSXForExpression`. Tools that read
  a `JSXForExpression`'s `left`, `right`, `await`, `init`, `test`, `update` or
  `body` read `loop.left`, `loop.body` and so on now. Its `index`, `key` and
  `empty` stay on the `JSXForExpression`. ESLint gets the arms of a `@switch` as
  `JSXSwitchCase` nodes, not `SwitchCase`, so selectors that match `SwitchCase` no
  longer match an `@case` or `@default`.

  The parser also returns its own scope manager, built with `eslint-scope`, which
  is now a dependency of `@tsrx/eslint-parser`. `semi --fix` no longer rewrites a
  `@for` head into code that does not parse, and `init-declarations` no longer
  reports a `@for` variable. Core `no-undef` and `no-unused-vars` see the loop's
  `index`, `key` and `@empty` branch in the right scopes, so `no-undef` no longer
  reports a declared `index`
  ([#559](https://github.com/tsrx-org/tsrx/issues/559)). Loop rules such as
  `no-await-in-loop` and `guard-for-in` now apply to `@for` too.

  A parse with `keywordTokens` records every token on the program as
  `tsrx_tokens`.

- [#1265](https://github.com/tsrx-org/tsrx/pull/1265)
  [`57a4232`](https://github.com/tsrx-org/tsrx/commit/57a42329f49a77da25dd46b2267308cb9aeb5ce8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Add
  `tsrx/jsx-curly-brace-presence`, a TSRX version of
  `react/jsx-curly-brace-presence` with the same options and messages
  ([#1249](https://github.com/tsrx-org/tsrx/issues/1249)). It doesn't unwrap a
  child that TSRX would read differently: a directive such as
  `{'@for (item of items)'}`, a comment such as `{'// note'}`, text that would
  join a comment or a directive clause beside it, or the first child of a
  `<style>`. With the react rule, `--fix` turned those into a file that doesn't
  parse, or into a comment that silently drops the text. The new
  `tsrx.configs.react` configuration, listed after eslint-plugin-react's, turns
  `react/jsx-curly-brace-presence` off for `.tsrx` files and this rule on.
  `recommended` and `strict` don't change.

- [#1284](https://github.com/tsrx-org/tsrx/pull/1284)
  [`b3dae68`](https://github.com/tsrx-org/tsrx/commit/b3dae68fb72dd0dc059103838416e4c4ac440f77)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Add
  `tsrx/no-unused-vars`, `tsrx/no-await-in-loop` and `tsrx/no-unreachable`, which
  wrap ESLint's core rules of the same names and understand TSRX syntax
  ([#1154](https://github.com/tsrx-org/tsrx/issues/1154)). `tsrx/no-unused-vars`
  suggests removing the whole `; index i` clause of an unused `@for` index,
  instead of leaving `index )`, which doesn't parse. `tsrx/no-await-in-loop` also
  reports an `await` in a `@for` key. `tsrx/no-unreachable` treats the arms of a
  `@switch` as alternatives, so after an arm that throws it doesn't report the
  other arms or the code after the `@switch`. Every other report and suggestion is
  the core rule's, except in the code `tsrx/no-unreachable` revives after a
  `@switch` arm that throws, the other arms and the code after the `@switch`,
  where it follows exits itself.

  A new `tsrx.configs.js` configuration, for `js.configs.recommended` users, turns
  off `no-unused-vars` and `no-unreachable` for `.tsrx` files and turns on their
  TSRX versions at `error`. List it after `js.configs.recommended`, and move any
  options you give the core rules to the TSRX rules. `recommended` and `strict`
  don't change. `tsrx/no-await-in-loop` stays opt-in: if you turn on
  `no-await-in-loop`, use `tsrx/no-await-in-loop` for `.tsrx` files instead.

- [#1094](https://github.com/tsrx-org/tsrx/pull/1094)
  [`6657dd9`](https://github.com/tsrx-org/tsrx/commit/6657dd9019d7b378be6f4cedb91b6083f7a4909c)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - `tsrx/valid-for-of-key`
  accepts a loop's declared `index` as its key
  (`@for (const item of items; index i; key i)`) instead of reporting
  `Variable 'i' is not defined`
  ([#559](https://github.com/tsrx-org/tsrx/issues/559)). It also reports an
  undeclared variable anywhere in the key. Before, it missed one inside an
  optional chain (`key missing?.id`), a non-null assertion, an `as` or `satisfies`
  expression, a spread, a sequence, a tagged template, an assignment, an update,
  `new`, `import()`, or a function
  ([#860](https://github.com/tsrx-org/tsrx/issues/860)).
- Updated dependencies
  [[`5d3bfa9`](https://github.com/tsrx-org/tsrx/commit/5d3bfa9cf2ded3e91e367d855fd5d27c4a990c60),
  [`fa2243d`](https://github.com/tsrx-org/tsrx/commit/fa2243d793e8fbc3855b71f5576bd0645643b499),
  [`88f8016`](https://github.com/tsrx-org/tsrx/commit/88f8016cdeecfcf1cbc6fb1eb6a9ae6814551746),
  [`d5015d2`](https://github.com/tsrx-org/tsrx/commit/d5015d25b33980d0509ecccf04a341081fee70db),
  [`8b1cfb5`](https://github.com/tsrx-org/tsrx/commit/8b1cfb5d07ca228cc3bcf2bf0683acfd5b967f0c)]:
  - @tsrx/eslint-parser@0.7.0

## 0.6.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.6.3

## 0.6.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.6.0

## 0.5.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.5.0

## 0.4.12

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.12

## 0.4.11

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.11

## 0.4.10

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.10

## 0.4.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.9

## 0.4.8

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.8

## 0.4.7

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.7

## 0.4.6

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.6

## 0.4.5

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.5

## 0.4.4

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.4

## 0.4.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.3

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.1

## 0.4.0

### Minor Changes

- [#110](https://github.com/tsrx-org/tsrx/pull/110)
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Remove lazy destructuring
  support per [RFC #106](https://github.com/tsrx-org/tsrx/discussions/106): the
  Prettier plugin no longer prints `&{ ... }` / `&[ ... ]` patterns, and the
  `tsrx/no-lazy-destructuring-in-modules` ESLint rule is removed from the plugin
  and its `recommended` and `strict` configs.

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.4.0

## 0.3.138

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.138

## 0.3.137

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.137

## 0.3.136

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.136

## 0.3.135

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.135

## 0.3.134

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.134

## 0.3.133

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.133

## 0.3.132

### Patch Changes

- [#53](https://github.com/tsrx-org/tsrx/pull/53)
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Support sibling-scoped
  `<style>` blocks, `$class`, and `apply` in editor and lint tooling: the fallback
  CSS extractor and the auto-insert tag matcher handle self-closing `<style … />`
  and `>` inside `apply={…}`, completions offer `<style>` and
  `<style apply={…} />` snippets, style diagnostics keep their `tsrx-style-*`
  codes, and the formatter keeps every new form idempotent. The `<style>`
  completion snippets describe the amended scope rule (a block is a child of an
  element or fragment and styles the items beside it, never its container, and raw
  CSS needs an enclosing `@{ … }` or control-flow body).

- Updated dependencies
  [[`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c)]:
  - @tsrx/eslint-parser@0.3.132

## 0.3.131

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.131

## 0.3.130

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.130

## 0.3.129

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.129

## 0.3.128

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.128

## 0.3.127

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.127

## 0.3.126

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.126

## 0.3.124

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.124

## 0.3.123

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.123

## 0.3.122

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.122

## 0.3.121

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.121

## 0.3.120

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.120

## 0.3.119

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.119

## 0.3.118

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.118

## 0.3.117

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.117

## 0.3.116

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.116

## 0.3.115

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.115

## 0.3.114

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.114

## 0.3.113

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.113

## 0.3.112

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.112

## 0.3.111

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.111

## 0.3.110

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.110

## 0.3.109

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.109

## 0.3.108

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.108

## 0.3.107

### Patch Changes

- Updated dependencies
  [[`21a43da`](https://github.com/Ripple-TS/ripple/commit/21a43da09713f28c5d2ae73633e5ca56e4cd8d1f)]:
  - @tsrx/eslint-parser@0.3.107

## 0.3.106

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.106

## 0.3.105

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.105

## 0.3.104

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.104

## 0.3.103

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.103

## 0.3.102

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.102

## 0.3.101

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.101

## 0.3.100

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.100

## 0.3.99

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.99

## 0.3.98

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.98

## 0.3.97

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.97

## 0.3.96

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.96

## 0.3.95

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.95

## 0.3.94

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.94

## 0.3.93

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.93

## 0.3.92

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.92

## 0.3.91

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.91

## 0.3.90

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.90

## 0.3.89

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.89

## 0.3.88

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.88

## 0.3.87

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.87

## 0.3.86

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.86

## 0.3.85

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.85

## 0.3.84

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.84

## 0.3.83

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.83

## 0.3.82

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.82

## 0.3.81

### Patch Changes

- Updated dependencies
  [[`b1256fd`](https://github.com/Ripple-TS/ripple/commit/b1256fdb5bf279ee7dd20bf1a71dcfccc47e279c)]:
  - @tsrx/eslint-parser@0.3.81

## 0.3.80

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.80

## 0.3.79

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.79

## 0.3.78

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.78

## 0.3.77

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.77

## 0.3.76

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.76

## 0.3.75

### Patch Changes

- [#1211](https://github.com/Ripple-TS/ripple/pull/1211)
  [`ac6f358`](https://github.com/Ripple-TS/ripple/commit/ac6f3582ca0b2814004439c882d6aa735c8afe50)
  Thanks [@trueadm](https://github.com/trueadm)! - Add diagnostics, lint autofix,
  and MCP advice for function bodies that forget `@{...}` before TSRX template
  output.

- Updated dependencies
  [[`ac6f358`](https://github.com/Ripple-TS/ripple/commit/ac6f3582ca0b2814004439c882d6aa735c8afe50)]:
  - @tsrx/eslint-parser@0.3.75

## 0.3.74

### Patch Changes

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Update ESLint traversal and
  rules for JSX code blocks and current TSRX template output rules.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Update language tooling for
  TSRX template fences, JSX control-flow directives, and JSX-shaped AST nodes.

- Updated dependencies
  [[`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)]:
  - @tsrx/eslint-parser@0.3.74

## 0.3.73

### Patch Changes

- Updated dependencies
  [[`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)]:
  - @tsrx/eslint-parser@0.3.73

## 0.3.72

### Patch Changes

- [#1185](https://github.com/Ripple-TS/ripple/pull/1185)
  [`0ea87fb`](https://github.com/Ripple-TS/ripple/commit/0ea87fb3cbef21c3c00d63cc2a1f3c9f34d01c24)
  Thanks [@trueadm](https://github.com/trueadm)! - Remove the reserved `<tsx>`
  expression wrapper and use TSRX fragments as the native expression form.

  Plain `<tsx>` is now treated as an ordinary element. Tooling now uses the
  `TsrxFragment` AST node for native fragments and updates formatting, linting,
  symbols, transforms, and generated docs around the simplified syntax.

- Updated dependencies
  [[`0ea87fb`](https://github.com/Ripple-TS/ripple/commit/0ea87fb3cbef21c3c00d63cc2a1f3c9f34d01c24)]:
  - @tsrx/eslint-parser@0.3.72

## 0.3.71

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.71

## 0.3.70

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.70

## 0.3.69

### Patch Changes

- [#1177](https://github.com/Ripple-TS/ripple/pull/1177)
  [`054bd1e`](https://github.com/Ripple-TS/ripple/commit/054bd1e75347e395f6c096f8e293d1baf8e03549)
  Thanks [@trueadm](https://github.com/trueadm)! - Parse tags and bare fragments
  as native TSRX by default, remove `component` keyword parsing, and
  compile/format/lint function components that return native TSRX across the
  React, Preact, Solid, Vue, and Ripple targets. Ripple component compilation now
  only renders TSRX reachable from returned values and supports string and `null`
  component returns.

  Ripple now also preserves directly called PascalCase helpers as ordinary
  functions while still compiling renderable component functions used as
  components or render entries.

  The old explicit TSRX wrapper tag is no longer special; TSRX elements and
  fragments are the default expression syntax, and the tag name is treated like
  any ordinary element name.

  Ripple now exports a typed `Fragment` helper from its public runtimes and
  supports `innerHTML` on both host elements and `Fragment`. Ripple also treats
  `innerHTML` from element spreads as rendered content instead of serializing it
  as an `innerhtml` attribute.

  The `{html ...}` template directive has been removed. Use each target's native
  raw HTML prop instead, such as `innerHTML` for Ripple/Solid/Vue or
  `dangerouslySetInnerHTML` for React/Preact.

  The `{text ...}` template directive has also been removed. Text values now use
  ordinary `{expr}` containers, with explicit coercion written as JavaScript
  (`String(value)`, `value + ''`, or a typed string value). Ripple optimizes
  clearly string-shaped expressions and typed string props into text-node updates
  without requiring a TSRX-specific directive.

- Updated dependencies
  [[`054bd1e`](https://github.com/Ripple-TS/ripple/commit/054bd1e75347e395f6c096f8e293d1baf8e03549)]:
  - @tsrx/eslint-parser@0.3.69

## 0.3.68

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.68

## 0.3.67

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.67

## 0.3.66

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.66

## 0.3.65

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.65

## 0.3.64

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.64

## 0.3.63

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.63

## 0.3.62

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.62

## 0.3.61

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.61

## 0.3.60

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.60

## 0.3.59

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.59

## 0.3.58

### Patch Changes

- Updated dependencies
  [[`aaa33db`](https://github.com/Ripple-TS/ripple/commit/aaa33dbdfdc7bef2d813bbe87689d9cdb2bae9ae)]:
  - @tsrx/eslint-parser@0.3.58

## 0.3.57

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.57

## 0.3.56

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.56

## 0.3.55

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.55

## 0.3.54

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.54

## 0.3.53

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.53

## 0.3.52

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.52

## 0.3.51

### Patch Changes

- [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Patch packages currently
  versioned at 0.3.50 to fix the bump that caused major 1.0.0 release with a minor
  changeset.

- Updated dependencies
  [[`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)]:
  - @tsrx/eslint-parser@0.3.51

## 0.3.50

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.50

## 0.3.49

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.49

## 0.3.48

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.48

## 0.3.47

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.47

## 0.3.46

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.46

## 0.3.45

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.45

## 0.3.44

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.44

## 0.3.43

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.43

## 0.3.42

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.42

## 0.3.41

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.41

## 0.3.40

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.40

## 0.3.39

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.39

## 0.3.38

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.38

## 0.3.37

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.37

## 0.3.36

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.36

## 0.3.35

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.35

## 0.3.34

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.34

## 0.3.33

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.33

## 0.3.32

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.32

## 0.3.31

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.31

## 0.3.30

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.30

## 0.3.29

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.29

## 0.3.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.28

## 0.3.27

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@0.3.27

## 0.3.26

### Patch Changes

- [`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Correct package versions.

- Updated dependencies
  [[`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3)]:
  - @tsrx/eslint-parser@0.3.26

## 1.0.1

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@1.0.1

## 1.0.0

### Patch Changes

- Updated dependencies []:
  - @tsrx/eslint-parser@1.0.0

## 0.3.25

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.25

## 0.3.24

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.24

## 0.3.23

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.23

## 0.3.22

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.22

## 0.3.21

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.21

## 0.3.20

### Patch Changes

- [#879](https://github.com/Ripple-TS/ripple/pull/879)
  [`7ff7cfa`](https://github.com/Ripple-TS/ripple/commit/7ff7cfad33b2c31f742d410d7e2450066b735d92)
  Thanks [@RazinShafayet2007](https://github.com/RazinShafayet2007)! - chore: drop
  Node 20 support

- Updated dependencies
  [[`7ff7cfa`](https://github.com/Ripple-TS/ripple/commit/7ff7cfad33b2c31f742d410d7e2450066b735d92)]:
  - @ripple-ts/eslint-parser@0.3.20

## 0.3.19

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.19

## 0.3.18

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.18

## 0.3.17

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.17

## 0.3.16

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.16

## 0.3.15

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.15

## 0.3.14

### Patch Changes

- [#866](https://github.com/Ripple-TS/ripple/pull/866)
  [`228f1bb`](https://github.com/Ripple-TS/ripple/commit/228f1bb36cd3e8506c422ed0997164bf5a0b5fe2)
  Thanks [@trueadm](https://github.com/trueadm)! - Extract compiler into
  `@tsrx/core` and `@tsrx/ripple` packages
  - `@tsrx/core`: Core compiler infrastructure — parser factory, scope management,
    utilities, constants, and type definitions
  - `@tsrx/ripple`: Ripple-specific compiler — RipplePlugin, analyze,
    client/server transforms
  - Remove compiler source code from `ripple` package (consumers should use
    `@tsrx/ripple`)
  - Migrate eslint-plugin type imports to `@tsrx/core/types/*`
  - Remove unused compiler dependencies from `ripple` package

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.14

## 0.3.13

### Patch Changes

- [`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `.rsrx` support across
  Ripple tooling and rename the repository's tracked `.ripple` modules to `.rsrx`.
- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.13

## 0.3.12

### Patch Changes

- [#859](https://github.com/Ripple-TS/ripple/pull/859)
  [`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)
  Thanks [@trueadm](https://github.com/trueadm)! - Add first-phase `.tsrx` support
  across the core Ripple tooling so Vite, Rollup, TypeScript, the language server,
  Prettier, ESLint, and editor integrations accept both `.ripple` and `.tsrx`
  files.

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.12

## 0.3.11

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.11

## 0.3.10

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.10

## 0.3.9

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.9

## 0.3.8

### Patch Changes

- [#834](https://github.com/Ripple-TS/ripple/pull/834)
  [`0b0447d`](https://github.com/Ripple-TS/ripple/commit/0b0447d3713efe7365f48a9dda6b5e6bf6452b02)
  Thanks [@trueadm](https://github.com/trueadm)! - Replace
  `no-introspect-in-modules` rule with `no-lazy-destructuring-in-modules` to match
  the new `&[]`/`&{}` lazy destructuring syntax

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.8

## 0.3.7

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.7

## 0.3.6

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.5

## 0.3.4

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.3.1

## 0.3.0

### Minor Changes

- [#779](https://github.com/Ripple-TS/ripple/pull/779)
  [`74a10cc`](https://github.com/Ripple-TS/ripple/commit/74a10cc5701962cd7c72b144d59b35ecb76263a3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Introduces #ripple namespace
  for creating ripple reactive entities without imports, such as array, object,
  map, set, date, url, urlSearchParams, mediaQuery. Adds track, untrack,
  trackSplit, effect, context, server, style to the namespace. Deprecates #[] and
  #{} in favor of #ripple[] and #ripple{}. Renames types and actual reactive
  imports for TrackedX entities, such as TrackedArray, TrackedObject, etc. into
  RippleArray, RippleObjec, etc.

### Patch Changes

- Updated dependencies
  [[`74a10cc`](https://github.com/Ripple-TS/ripple/commit/74a10cc5701962cd7c72b144d59b35ecb76263a3)]:
  - @ripple-ts/eslint-parser@0.3.0

## 0.2.216

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.216

## 0.2.215

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.215

## 0.2.214

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.214

## 0.2.213

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.213

## 0.2.212

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.212

## 0.2.211

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.211

## 0.2.210

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.210

## 0.2.209

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/eslint-parser@0.2.209
