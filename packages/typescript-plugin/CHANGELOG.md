# @tsrx/typescript-plugin

## 0.7.34

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.11

## 0.7.33

### Patch Changes

- [#1677](https://github.com/tsrx-org/tsrx/pull/1677)
  [`cbdc1df`](https://github.com/tsrx-org/tsrx/commit/cbdc1dfa1479b804fa59990aa510be5464dd33fb)
  Thanks [@trueadm](https://github.com/trueadm)! - Apply a `// @ts-expect-error`
  above a Vue component to the whole line, as on the other targets. In a component
  with props, it only covered the props' types. An error in a type parameter, a
  default value or the body was still reported, and the comment was reported as
  unused:

  ```tsx
  // @ts-expect-error
  export component List<T extends Missing>(items: T[]) @{ <ul /> }
  ```

  One above a prop now also covers the prop's default value and its pattern on
  Vue, not only its type.

  On the other targets, a comment above a component no longer hides errors in
  props that are on later lines:

  ```tsx
  // @ts-expect-error
  export component List<T extends Missing>(
  	items: T[],
  	label: Mising, // now reported
  ) @{ <ul /> }
  ```

  Renaming a type parameter from a prop's type now renames all of its uses on Vue.

- Updated dependencies
  [[`cbdc1df`](https://github.com/tsrx-org/tsrx/commit/cbdc1dfa1479b804fa59990aa510be5464dd33fb),
  [`870a4ec`](https://github.com/tsrx-org/tsrx/commit/870a4ecbb34b24ed41a0e159108d20787a443082)]:
  - @tsrx/vue@0.7.9
  - @tsrx/content-mapper@0.1.11
  - @tsrx/solid@0.5.0
  - @tsrx/preact@0.4.26
  - @tsrx/react@0.5.26

## 0.7.32

### Patch Changes

- [#1669](https://github.com/tsrx-org/tsrx/pull/1669)
  [`2b4a90d`](https://github.com/tsrx-org/tsrx/commit/2b4a90dee1263eb581eb3a283be7c935a00a2ea6)
  Thanks [@trueadm](https://github.com/trueadm)! - Report the error for text a
  component doesn't take as a child (TS2747) on the text. TypeScript 7 put it on
  an unrelated line when the text came after another child, and `tsrx-tsc` and
  editors with TypeScript 5.9 put it at the end of an arrow function's body:

  ```tsx
  component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }

  <Menu><MenuItem />text</Menu>;
  items.map(() => <Menu>text</Menu>);
  ```

- [#1673](https://github.com/tsrx-org/tsrx/pull/1673)
  [`3833c34`](https://github.com/tsrx-org/tsrx/commit/3833c34a15a44d064a0581f62e16d01525bbecd6)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix where type errors are
  reported in editors and by `tsrx-tsc` with TypeScript 5.9. In type parameters or
  type arguments over several lines, an error could be placed too early, or on
  another line:

  ```tsx
  export function pick<
    T extends { id: string },
    K extends T['key'], // the error was reported before the type, or on the line above
  >(item: T, key: K) {}
  ```

  TypeScript 5.9 can now report errors it missed before. It left out an error on a
  type that ends in `]`, `}` or `>`, such as `T['key']` outside a list of type
  parameters.

  With TypeScript 7, an error in type arguments over several lines is now on the
  right line too.

- [#1671](https://github.com/tsrx-org/tsrx/pull/1671)
  [`5629d36`](https://github.com/tsrx-org/tsrx/commit/5629d36d3840a6e8c1a3bc09e30f73f834cbbce2)
  Thanks [@trueadm](https://github.com/trueadm)! - Report an error in a Vue
  component's type parameter once, where it is written. In editors, `tsrx-tsc` and
  TypeScript 7, it was reported two or three times, some of them at a wrong place:

  ```tsx
  export component List<
  	T extends Missing,
  >(items: T[]) @{ <ul /> }
  ```

  A `// @ts-expect-error` above a type parameter now covers its error on Vue. A
  `const` type parameter is no longer an error there, and one that nothing uses is
  reported with `noUnusedParameters`.

- Updated dependencies
  [[`2b4a90d`](https://github.com/tsrx-org/tsrx/commit/2b4a90dee1263eb581eb3a283be7c935a00a2ea6),
  [`3833c34`](https://github.com/tsrx-org/tsrx/commit/3833c34a15a44d064a0581f62e16d01525bbecd6),
  [`5629d36`](https://github.com/tsrx-org/tsrx/commit/5629d36d3840a6e8c1a3bc09e30f73f834cbbce2)]:
  - @tsrx/react@0.5.25
  - @tsrx/preact@0.4.25
  - @tsrx/solid@0.4.25
  - @tsrx/vue@0.7.8
  - @tsrx/content-mapper@0.1.10

## 0.7.31

### Patch Changes

- [#1663](https://github.com/tsrx-org/tsrx/pull/1663)
  [`3b0e6fe`](https://github.com/tsrx-org/tsrx/commit/3b0e6fe0a5d6924d454268e937766a6486c188e3)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix `@ts-expect-error` and
  `@ts-ignore` in the middle of a statement, in editors, `tsrx-tsc` and
  TypeScript 7. They had no effect there, and now cover the next line as in a
  `.tsx` file:

  ```tsx
  const size =
    // @ts-expect-error
    parse(input) satisfies Size;

  <Item
    // @ts-expect-error
    label={1}
    size={size}
  />;
  ```

  A `@ts-expect-error` that had no effect before can now be reported as unused.

- Updated dependencies
  [[`3b0e6fe`](https://github.com/tsrx-org/tsrx/commit/3b0e6fe0a5d6924d454268e937766a6486c188e3),
  [`f9540a7`](https://github.com/tsrx-org/tsrx/commit/f9540a7004dcbeb1982b79302344035d4bbd1291)]:
  - @tsrx/react@0.5.24
  - @tsrx/preact@0.4.24
  - @tsrx/solid@0.4.24
  - @tsrx/vue@0.7.7
  - @tsrx/content-mapper@0.1.9

## 0.7.30

### Patch Changes

- [#1654](https://github.com/tsrx-org/tsrx/pull/1654)
  [`2424ae6`](https://github.com/tsrx-org/tsrx/commit/2424ae69b22f827f57eb89c7b129a431ed702167)
  Thanks [@trueadm](https://github.com/trueadm)! - Type check `component`
  declarations and the render types `renders`, `renders?` and `renders*`
  ([#1648](https://github.com/tsrx-org/tsrx/issues/1648)), in editors, `tsrx-tsc`
  and TypeScript 7:

  ```tsx
  component MenuItem(label: string) @{ <li>{label}</li> }
  component DangerItem() renders MenuItem @{ <MenuItem label="Delete" /> }

  component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }

  <Menu>
  	<DangerItem />
  	{/* error: a <p> isn't a MenuItem */}
  	<p />
  </Menu>
  ```

  A component also can't be called, declared inside another component or a hook,
  use `this`, or assign to its props, and every path through it has to return. A
  `ref` prop needs React 19 or Preact 11.

- [#1656](https://github.com/tsrx-org/tsrx/pull/1656)
  [`7f35b46`](https://github.com/tsrx-org/tsrx/commit/7f35b46c347ed552b14c56691167b6b8ff094a06)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix `@ts-expect-error` and
  `@ts-ignore` in templates, in editors, `tsrx-tsc` and TypeScript 7. Each now
  covers the next line and no other:

  ```tsx
  <List>
    {/* @ts-expect-error */}
    <Item label={1} />
    <Item label={2} /> {/* no longer hidden by the comment above */}
    @if (open){' '}
    {
      // @ts-expect-error -- no longer ignored in a block
      <Item label={3} />
    }
  </List>
  ```

- Updated dependencies
  [[`5ac92e4`](https://github.com/tsrx-org/tsrx/commit/5ac92e4e85fb91fdc24263069e6fcc3fe10febb3),
  [`2424ae6`](https://github.com/tsrx-org/tsrx/commit/2424ae69b22f827f57eb89c7b129a431ed702167),
  [`7f35b46`](https://github.com/tsrx-org/tsrx/commit/7f35b46c347ed552b14c56691167b6b8ff094a06)]:
  - @tsrx/react@0.5.23
  - @tsrx/preact@0.4.23
  - @tsrx/solid@0.4.23
  - @tsrx/vue@0.7.6
  - @tsrx/content-mapper@0.1.8

## 0.7.29

### Patch Changes

- [#1629](https://github.com/tsrx-org/tsrx/pull/1629)
  [`400d1bb`](https://github.com/tsrx-org/tsrx/commit/400d1bbc1dab2684b38c92dc5eb138866a6230d3)
  Thanks [@trueadm](https://github.com/trueadm)! - Add opt-in `tsrx.strict` mode
  diagnostics (`TSRX2038`–`TSRX2041`, `TSRX3016`), finite-union `@switch`
  exhaustiveness checking in strict type-checking output, and structured
  `suggestions` edits on `CompileError` diagnostics.

- [#1633](https://github.com/tsrx-org/tsrx/pull/1633)
  [`c6098c8`](https://github.com/tsrx-org/tsrx/commit/c6098c89f05fb85d009416c9b8d7ad44392f7cc5)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - `tsrx-tsc` accepts a
  `contentMappers` entry for `@tsrx/content-mapper` that leaves out
  `"extensions"`, on TypeScript 7.1.2 or newer (7.1.1-rc and nightlies from
  2026-11-12 on also work), which takes the extension from the mapper's
  `package.json`. On an older TypeScript 7 build it stops with a message to add
  `"extensions": [".tsrx"]` or update TypeScript, instead of letting `tsc` skip
  your `.tsrx` files.

- [#1641](https://github.com/tsrx-org/tsrx/pull/1641)
  [`c10edda`](https://github.com/tsrx-org/tsrx/commit/c10edda6909ee6e6bf52a94861dfeac6ec2d7ba4)
  Thanks [@trueadm](https://github.com/trueadm)! - TypeScript 7.1 is released, so
  `tsrx-tsc` and the VS Code extension now tell you to install `typescript@latest`
  to type-check `.tsrx` files with TypeScript 7, where they suggested
  `typescript@next` or `typescript@rc`.
- Updated dependencies
  [[`c6098c8`](https://github.com/tsrx-org/tsrx/commit/c6098c89f05fb85d009416c9b8d7ad44392f7cc5),
  [`6b90a22`](https://github.com/tsrx-org/tsrx/commit/6b90a22271246d326be9b2d849e63404b5feedb4),
  [`400d1bb`](https://github.com/tsrx-org/tsrx/commit/400d1bbc1dab2684b38c92dc5eb138866a6230d3)]:
  - @tsrx/content-mapper@0.1.7
  - @tsrx/react@0.5.22
  - @tsrx/preact@0.4.22
  - @tsrx/solid@0.4.22
  - @tsrx/vue@0.7.5

## 0.7.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.21
  - @tsrx/react@0.5.21
  - @tsrx/solid@0.4.21
  - @tsrx/vue@0.7.4

## 0.7.27

### Patch Changes

- [#1621](https://github.com/tsrx-org/tsrx/pull/1621)
  [`78e2b26`](https://github.com/tsrx-org/tsrx/commit/78e2b26f60ab9cf6a550f1cf462ff7952ceb034f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Accept the prereleases
  of TypeScript 7.1 and 7.2 as the `typescript` peer dependency: `typescript@next`
  (now a 7.2 nightly), `typescript@rc` and `typescript@beta`. npm refused to
  install them beside these packages (`ERESOLVE`), although they work.
- Updated dependencies []:
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.20
  - @tsrx/react@0.5.20
  - @tsrx/solid@0.4.20
  - @tsrx/vue@0.7.3

## 0.7.26

### Patch Changes

- Updated dependencies
  [[`dec99c0`](https://github.com/tsrx-org/tsrx/commit/dec99c015ef740c5dae56b211452a3e5719c78ef)]:
  - @tsrx/vue@0.7.2
  - @tsrx/content-mapper@0.1.6

## 0.7.25

### Patch Changes

- Updated dependencies
  [[`341f68a`](https://github.com/tsrx-org/tsrx/commit/341f68a0663d13ee67c22782059714d1dbbcdb2c),
  [`2971177`](https://github.com/tsrx-org/tsrx/commit/297117740f561fc1e8800a35075c426696aaaa2d)]:
  - @tsrx/vue@0.7.1
  - @tsrx/content-mapper@0.1.6

## 0.7.24

### Patch Changes

- Updated dependencies
  [[`fa6e496`](https://github.com/tsrx-org/tsrx/commit/fa6e496dab93ede54c58c8bd603122dabb69527d),
  [`f2ebda7`](https://github.com/tsrx-org/tsrx/commit/f2ebda7bba853d8a90fb98e70c460255b6016010),
  [`53af001`](https://github.com/tsrx-org/tsrx/commit/53af001415b99dda8aa88561932ed721b72912ea),
  [`2af2abf`](https://github.com/tsrx-org/tsrx/commit/2af2abf4fe279c874ac5c361f9f7e8682502c93f)]:
  - @tsrx/vue@0.7.0
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.19
  - @tsrx/react@0.5.19
  - @tsrx/solid@0.4.19

## 0.7.23

### Patch Changes

- Updated dependencies
  [[`3269f5d`](https://github.com/tsrx-org/tsrx/commit/3269f5dade22e841dc7fd00394627ca85abebed6)]:
  - @tsrx/vue@0.6.2
  - @tsrx/content-mapper@0.1.6

## 0.7.22

### Patch Changes

- Updated dependencies
  [[`8b04018`](https://github.com/tsrx-org/tsrx/commit/8b04018b84c472b12eda247bf66bba4e291efac8),
  [`e305d97`](https://github.com/tsrx-org/tsrx/commit/e305d97aa4158cedb7dd938377957825e900b146),
  [`f449b3b`](https://github.com/tsrx-org/tsrx/commit/f449b3b48b69b81eda79159e044417c4913c6b11)]:
  - @tsrx/vue@0.6.1
  - @tsrx/content-mapper@0.1.6

## 0.7.21

### Patch Changes

- Updated dependencies
  [[`74d9454`](https://github.com/tsrx-org/tsrx/commit/74d94543d5cb5b79c40d7ebd657602a1febf8f20),
  [`6fa84c3`](https://github.com/tsrx-org/tsrx/commit/6fa84c3385702c42f00e38b5ee291cfd08d0df30),
  [`32c6dac`](https://github.com/tsrx-org/tsrx/commit/32c6dac87120895e0e8a9e6b78fc7e16154ab876),
  [`9b1ebb0`](https://github.com/tsrx-org/tsrx/commit/9b1ebb03377108b9ca1d25efe3e6eaef85281591),
  [`ce054fe`](https://github.com/tsrx-org/tsrx/commit/ce054feadcd9e9e2f562c7d220bdeb1fcf4cd63b)]:
  - @tsrx/vue@0.6.0
  - @tsrx/content-mapper@0.1.6

## 0.7.20

### Patch Changes

- Updated dependencies
  [[`31eea6d`](https://github.com/tsrx-org/tsrx/commit/31eea6de20ac9c0acf9dd96534740ae4903d2704),
  [`7bbeac1`](https://github.com/tsrx-org/tsrx/commit/7bbeac1e7823505cb91c3a5a08e535e55a195385)]:
  - @tsrx/vue@0.5.2
  - @tsrx/content-mapper@0.1.6

## 0.7.19

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.18
  - @tsrx/react@0.5.18
  - @tsrx/solid@0.4.18
  - @tsrx/vue@0.5.1

## 0.7.18

### Patch Changes

- Updated dependencies
  [[`16cab6d`](https://github.com/tsrx-org/tsrx/commit/16cab6dd126fad920bb8b236c7003e07117a879f),
  [`50c2ecf`](https://github.com/tsrx-org/tsrx/commit/50c2ecf6de886fe8ec3b89991f17cb522df1bb60),
  [`0c6435a`](https://github.com/tsrx-org/tsrx/commit/0c6435aa7b72adc952819125d2d3c4b09386e1c3)]:
  - @tsrx/vue@0.5.0
  - @tsrx/content-mapper@0.1.6

## 0.7.17

### Patch Changes

- [#1538](https://github.com/tsrx-org/tsrx/pull/1538)
  [`067df6e`](https://github.com/tsrx-org/tsrx/commit/067df6e29a610d862df19fd381608ce0c0fd6ce9)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The editor now shows a
  compile error that has no mapping of its own range over the code in its range
  that reports diagnostics. The language server spanned the error over every
  mapping that overlaps its range, so a mapping of a whole directive around it,
  which doesn't report diagnostics, put it on code that doesn't map back, and the
  editor showed it nowhere: a nested `break` in an `@switch` case
  (`if (x) break;`, `TSRX2008`) on React, Preact, Vue and Hono. It now spans the
  mappings that report diagnostics first, and no other error's anchor; with none,
  it spans all of them, as before.
- Updated dependencies
  [[`b28a7b2`](https://github.com/tsrx-org/tsrx/commit/b28a7b204daab0607316394e5358b07dea5d91a8),
  [`5e57f47`](https://github.com/tsrx-org/tsrx/commit/5e57f47073b630f2c1162ad798c022fe4cab85f7)]:
  - @tsrx/solid@0.4.17
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.17
  - @tsrx/react@0.5.17
  - @tsrx/vue@0.4.17

## 0.7.16

### Patch Changes

- Updated dependencies
  [[`8755f2c`](https://github.com/tsrx-org/tsrx/commit/8755f2c531b09c163681df6c42d38176ca443df0),
  [`b721193`](https://github.com/tsrx-org/tsrx/commit/b7211934e8774fa49a0d969a08a261bbf1d71d0b)]:
  - @tsrx/solid@0.4.16
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.16
  - @tsrx/react@0.5.16
  - @tsrx/vue@0.4.16

## 0.7.15

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.6
  - @tsrx/preact@0.4.15
  - @tsrx/react@0.5.15
  - @tsrx/solid@0.4.15
  - @tsrx/vue@0.4.15

## 0.7.14

### Patch Changes

- [#1492](https://github.com/tsrx-org/tsrx/pull/1492)
  [`835320d`](https://github.com/tsrx-org/tsrx/commit/835320d4a7660a7e382a166cb2a8c1188e064c98)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The closing tag the
  editor inserts after a JSX tag whose name has a Unicode escape now has the name
  the escape spells: typing `>` after `<Inn\u0065r` inserts `</Inner>`, and after
  `<st\u0079le` `</style>`, in the TSRX language server and through the TypeScript
  plugin. The language server inserted `</Inn>` and `</st>`, the TypeScript plugin
  `</st\u0079le>`, which doesn't end a `<style>` body. Tags whose names are
  spelled differently but read the same (`<Inner><Inn\u0065r>`) now count as the
  same tag when deciding whether one still needs its closing tag.
- Updated dependencies
  [[`e75d581`](https://github.com/tsrx-org/tsrx/commit/e75d581a055287586532f674edc110d7041f3d6c),
  [`e65e512`](https://github.com/tsrx-org/tsrx/commit/e65e5125ae4c3fc46efd787ad6521a90283a484a)]:
  - @tsrx/content-mapper@0.1.6
  - @tsrx/solid@0.4.14
  - @tsrx/preact@0.4.14
  - @tsrx/react@0.5.14
  - @tsrx/vue@0.4.14

## 0.7.13

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.5
  - @tsrx/preact@0.4.13
  - @tsrx/react@0.5.13
  - @tsrx/solid@0.4.13
  - @tsrx/vue@0.4.13

## 0.7.12

### Patch Changes

- Updated dependencies
  [[`8e2322c`](https://github.com/tsrx-org/tsrx/commit/8e2322c905b3404605104dd2f9e547f8c81348ef),
  [`bc099a7`](https://github.com/tsrx-org/tsrx/commit/bc099a772a31729395ba5d2b052e57015d1eb6ed),
  [`f282066`](https://github.com/tsrx-org/tsrx/commit/f2820665ceee6ee99ec454e788e50590e2ec4fac),
  [`b6a8d06`](https://github.com/tsrx-org/tsrx/commit/b6a8d060582e4b8ff952beec13b13e9229108cb2),
  [`6a34f10`](https://github.com/tsrx-org/tsrx/commit/6a34f107ee821545b25f9771bba768bc2a9f88f5)]:
  - @tsrx/content-mapper@0.1.5
  - @tsrx/solid@0.4.12
  - @tsrx/vue@0.4.12
  - @tsrx/preact@0.4.12
  - @tsrx/react@0.5.12

## 0.7.11

### Patch Changes

- Updated dependencies
  [[`2ad6122`](https://github.com/tsrx-org/tsrx/commit/2ad61220197b4bcb1d8fc5edfff22f004991b985)]:
  - @tsrx/solid@0.4.11
  - @tsrx/vue@0.4.11
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.11
  - @tsrx/react@0.5.11

## 0.7.10

### Patch Changes

- [#1429](https://github.com/tsrx-org/tsrx/pull/1429)
  [`ce4150b`](https://github.com/tsrx-org/tsrx/commit/ce4150b5e6adc18f336584877f8b4e70a902183c)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Add **Find File
  References** for `.tsrx` files in VS Code on TypeScript 5.9 and 6. Right-click a
  `.tsrx` file in the Explorer or its editor tab, or run **TSRX: Find File
  References**, to list the `.ts`, `.js` and `.tsrx` files that import it in the
  References view, as VS Code's own command does for `.ts` files (that command
  refuses `.tsrx` files). With no folder open, they show where
  `references.preferredLocation` says. `@tsrx/typescript-plugin` adds the
  `_tsrx:fileReferences` request for it, which runs tsserver's `fileReferences`
  and gives the references in `.tsrx` importers at their source positions.
  TypeScript 7 has no Find File References yet (microsoft/TypeScript#63806), so
  there the command says so.
- Updated dependencies
  [[`f0039f8`](https://github.com/tsrx-org/tsrx/commit/f0039f8aa08ccb58516b34ac2d5e99b22b50eae5)]:
  - @tsrx/solid@0.4.10
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.10
  - @tsrx/react@0.5.10
  - @tsrx/vue@0.4.10

## 0.7.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.9
  - @tsrx/react@0.5.9
  - @tsrx/solid@0.4.9
  - @tsrx/vue@0.4.9

## 0.7.8

### Patch Changes

- Updated dependencies
  [[`7607d2b`](https://github.com/tsrx-org/tsrx/commit/7607d2b1bc87622b60aeefa4362669c76b8f87c9),
  [`70f7d64`](https://github.com/tsrx-org/tsrx/commit/70f7d642950483081dbede9fe3a2cbbcb32070bf),
  [`390af1c`](https://github.com/tsrx-org/tsrx/commit/390af1c3857c60f51da2afe0ca203df039c1a923)]:
  - @tsrx/vue@0.4.8
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.8
  - @tsrx/react@0.5.8
  - @tsrx/solid@0.4.8

## 0.7.7

### Patch Changes

- Updated dependencies
  [[`1c05e13`](https://github.com/tsrx-org/tsrx/commit/1c05e13519bb63260ab00e385222c3a4ad5ade11),
  [`68592f4`](https://github.com/tsrx-org/tsrx/commit/68592f42009fbb557aff493acf5c0ab0c7195f87),
  [`d9c2a14`](https://github.com/tsrx-org/tsrx/commit/d9c2a14eb0211dc932b164380509d21e1e4dff8b)]:
  - @tsrx/solid@0.4.7
  - @tsrx/vue@0.4.7
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.7
  - @tsrx/react@0.5.7

## 0.7.6

### Patch Changes

- Updated dependencies
  [[`a627c45`](https://github.com/tsrx-org/tsrx/commit/a627c4560a21fe3a773150b79260d84f99f63395),
  [`e0ba2b7`](https://github.com/tsrx-org/tsrx/commit/e0ba2b797fdd42a4770be2b486d8e92a03f71641)]:
  - @tsrx/vue@0.4.6
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.6
  - @tsrx/react@0.5.6
  - @tsrx/solid@0.4.6

## 0.7.5

### Patch Changes

- Updated dependencies
  [[`7e7fb73`](https://github.com/tsrx-org/tsrx/commit/7e7fb7361e62df0368dca7444c20b7a20b312a57),
  [`b274983`](https://github.com/tsrx-org/tsrx/commit/b274983a48d0a9d08724b98e51d18e9ac797827b),
  [`c4e6c8f`](https://github.com/tsrx-org/tsrx/commit/c4e6c8f0c1be4b82de6f86ce501f0b31c1245304),
  [`0a9f334`](https://github.com/tsrx-org/tsrx/commit/0a9f334696e37f2486cc84536e4ef24afd696665),
  [`a3328f9`](https://github.com/tsrx-org/tsrx/commit/a3328f90581dfd159ef9c79cbb1f790ee7b009a3)]:
  - @tsrx/react@0.5.5
  - @tsrx/preact@0.4.5
  - @tsrx/solid@0.4.5
  - @tsrx/vue@0.4.5
  - @tsrx/content-mapper@0.1.4

## 0.7.4

### Patch Changes

- Updated dependencies
  [[`bd00fda`](https://github.com/tsrx-org/tsrx/commit/bd00fda786d00d3cd3d10208b8deba6139ac8dea)]:
  - @tsrx/solid@0.4.4
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.4
  - @tsrx/react@0.5.4
  - @tsrx/vue@0.4.4

## 0.7.3

### Patch Changes

- Updated dependencies
  [[`f50dd3e`](https://github.com/tsrx-org/tsrx/commit/f50dd3ed94cc659ff733c82b66e148357d9b1a35)]:
  - @tsrx/vue@0.4.3
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.3
  - @tsrx/react@0.5.3
  - @tsrx/solid@0.4.3

## 0.7.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.2
  - @tsrx/react@0.5.2
  - @tsrx/solid@0.4.2
  - @tsrx/vue@0.4.2

## 0.7.1

### Patch Changes

- [#1340](https://github.com/tsrx-org/tsrx/pull/1340)
  [`f23ebb0`](https://github.com/tsrx-org/tsrx/commit/f23ebb0e1da477f396d6ea74a134d1c0a01531f5)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - `tsrx-tsc` on
  TypeScript 5.9 and 6 now fails when a `.tsrx` file has a TSRX compile error,
  collected or fatal: where TypeScript alone would exit 0, it exits 2, the code
  tsc gives a run that reports errors and emits. A warning doesn't change the exit
  code. It prints the TSRX compiler's own errors and warnings the way `tsc` prints
  a diagnostic, without the `[tsrx-tsc] ` prefix and with the path relative to the
  current directory, such as `src/App.tsrx(4,2): error TSRX2011: …`. They go to
  standard output, before TypeScript's diagnostics, in the shape of tsc's
  `--pretty false` output, and tsc's own error count leaves them out. A mistake
  the TSRX parser reports with a TypeScript code, such as `TS1186`, no longer
  prints a second time when TypeScript reports the same code at the same place.
- Updated dependencies
  [[`440bd21`](https://github.com/tsrx-org/tsrx/commit/440bd21bedc3e32a939f7cd9130bc6e0728ab6cd),
  [`daf8c84`](https://github.com/tsrx-org/tsrx/commit/daf8c84f815e1d834f2699ab4b4397b8022afcd0),
  [`2015571`](https://github.com/tsrx-org/tsrx/commit/20155718ffe8c8d445dd93729168d8a888a5e7bb),
  [`a0f7749`](https://github.com/tsrx-org/tsrx/commit/a0f77497f4370b2ff04412b35f8b3f0a0c0748a8)]:
  - @tsrx/solid@0.4.1
  - @tsrx/vue@0.4.1
  - @tsrx/content-mapper@0.1.4
  - @tsrx/preact@0.4.1
  - @tsrx/react@0.5.1

## 0.7.0

### Patch Changes

- [#1277](https://github.com/tsrx-org/tsrx/pull/1277)
  [`180067b`](https://github.com/tsrx-org/tsrx/commit/180067b45544efd9638df0d981a05327e7f78a58)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Declarations inside
  `<script>` bodies are document symbols again: the Outline, breadcrumbs and Go to
  Symbol in File list each body as a `<script>` symbol whose children are the
  body's top-level declarations (variables, functions, classes, interfaces, type
  aliases and enums, with the members and locals other declarations show). They
  went missing when bodies became blocks of the generated TypeScript, which
  TypeScript's navigation tree skips. It works on every TypeScript backend. Data
  blocks such as `<script type="application/json">` get no symbol. Enums declared
  elsewhere in a `.tsrx` file are now listed too.

- [#1273](https://github.com/tsrx-org/tsrx/pull/1273)
  [`135ce77`](https://github.com/tsrx-org/tsrx/commit/135ce776f67596af641c8f2772d0321dbd73274e)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A loose compile, the
  one the editor, `tsrx-tsc` and `@tsrx/content-mapper` run, now reports an
  unclosed tag (TSRX1001) or a mismatched closing tag (TSRX1002), as a collecting
  compile does, instead of recovering silently. `<div>` with no closing tag,
  `<div><span></div>` and `return <div>;` now show an error in the editor and
  through TypeScript 7's `tsc --runExternalCode`, where the build's strict compile
  already rejected them.

  The editor's generated code now closes such a tag, with a closing tag that has
  no mapping, so it is valid TSX: TypeScript no longer adds TS17008 or TS1005 to
  the parser's error, and hover, completions and diagnostics elsewhere in the file
  keep working. An undefined component left unclosed, such as
  `<div><Missing>valid</div>`, is reported as undefined once, at its name, not
  again on a closing tag around it, including a dynamic one or one followed by
  more text. The language server shows an error whose position has no mapping
  (such as an empty unclosed `<>`) on the nearest code before it, not at the start
  of the file. The tsserver plugin's closing-tag answer
  (`getJsxClosingTagAtPosition`) reads the parsed source for such a tag, as the
  language server's auto-insert does. Strict compiles are unchanged.

- [#1111](https://github.com/tsrx-org/tsrx/pull/1111)
  [`d34a9d3`](https://github.com/tsrx-org/tsrx/commit/d34a9d3b5da40a1d0efd34d89e85acc8cc72e839)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On TypeScript 5.9 and
  6, auto-import now adds the import in two cases where it inserted nothing in a
  `.tsrx` file: the auto-import completion for a name that needs a new import line
  ([#1026](https://github.com/tsrx-org/tsrx/issues/1026)), and the completion, the
  **Add import from** quick fix and **Add all missing imports** in a file that has
  no imports yet ([#828](https://github.com/tsrx-org/tsrx/issues/828)). The first
  import goes where TypeScript puts it in a `.tsx` file: after a hashbang, a
  directive prologue such as `'use client';`, and pinned, triple-slash or detached
  comments at the top of the file.

- [#1294](https://github.com/tsrx-org/tsrx/pull/1294)
  [`910dbae`](https://github.com/tsrx-org/tsrx/commit/910dbaea2d709ff2f53bf800042c8914bd336939)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Carry diagnostic
  severity and codes through the collected-error channel end to end.
  `CompileError` gains an optional `severity: 'error' | 'warning'` (absent means
  error) and `error()` accepts it as a trailing parameter, so consumer compilers
  can publish warning-severity diagnostics. `error()` never throws a warning: in a
  compile that doesn't collect, such as a build, it drops it. `tsrx-tsc` now
  prints collected diagnostics in tsc convention —
  `[tsrx-tsc] file(line,col): <error|warning> <code>: message` — instead of
  dropping `code`. The language server's compile-diagnostic plugin maps
  `severity: 'warning'` entries to real editor warnings.

- [#1285](https://github.com/tsrx-org/tsrx/pull/1285)
  [`b7b73e5`](https://github.com/tsrx-org/tsrx/commit/b7b73e566a458e4977ea52210627554d1b8bce07)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Under
  `"module": "node16"` or `"nodenext"`, `.tsrx` files now take their module format
  from the nearest `package.json`, as `.ts` files do. Before, `tsrx-tsc`, the
  tsserver plugin and the language server treated every `.tsrx` file as CommonJS,
  so `import.meta` reported `TS1470` ("The 'import.meta' meta-property is not
  allowed in files which will build into CommonJS output") even in a
  `"type": "module"` package. A `.tsrx` file in a `"type": "commonjs"` package
  still reports it. TypeScript 7 (`@tsrx/content-mapper`) already did this.

- [#1100](https://github.com/tsrx-org/tsrx/pull/1100)
  [`407f8ca`](https://github.com/tsrx-org/tsrx/commit/407f8cac8cd746698551f737b813850933b23c30)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On TypeScript 5.9 and 6
  (the classic `tsrx-tsc` path), `tsrx-tsc` no longer writes the editor-only
  `ImportMetaEnv` / `ImportMeta` globals into the declaration files of `.tsrx`
  modules that use `import.meta.env.platform` flags. Before, a consumer that
  imported two such modules failed with `TS2374: Duplicate index signature`, and
  every emitted module forced the library's platform onto the consumer's
  `import.meta.env` types. Authored global augmentations are kept. The TypeScript
  7 native path is not covered yet.

  An incremental build (`tsrx-tsc -b`, or `incremental: true`) that has nothing to
  rebuild keeps declaration files written before this release; run it once with
  `--force`, or delete the output, to rewrite them.

- Updated dependencies
  [[`2bc4f1f`](https://github.com/tsrx-org/tsrx/commit/2bc4f1fc5fcb9863c926ab3d01b0407e89bbf639),
  [`334af09`](https://github.com/tsrx-org/tsrx/commit/334af09f6686dcc619796c0911debacbe6ab307f),
  [`972010b`](https://github.com/tsrx-org/tsrx/commit/972010b3654c907baa25cf2f03e3cad9b3d6c6fd),
  [`6e5aeab`](https://github.com/tsrx-org/tsrx/commit/6e5aeab2c793e4c701384fd117a9573b029ffeab),
  [`b6953e0`](https://github.com/tsrx-org/tsrx/commit/b6953e0a2676661cf40c4b4772a14419443bb1c6),
  [`b70c3a2`](https://github.com/tsrx-org/tsrx/commit/b70c3a2e055655384bd4febe59e4ac2c584796d8),
  [`3cecb2c`](https://github.com/tsrx-org/tsrx/commit/3cecb2c59ded5c708167b9a94606a20118334faf),
  [`d0a00dc`](https://github.com/tsrx-org/tsrx/commit/d0a00dc54713b459a208fb2e044158a46b0143da),
  [`4d1def9`](https://github.com/tsrx-org/tsrx/commit/4d1def98977820da6206df0c189a7f525203298e),
  [`2b465b4`](https://github.com/tsrx-org/tsrx/commit/2b465b432b515c07047e3eadeb66ff34df95de2d),
  [`3603935`](https://github.com/tsrx-org/tsrx/commit/36039352946b9466f337f00dbc4e0662ba78a395),
  [`d18720d`](https://github.com/tsrx-org/tsrx/commit/d18720d75e143c26d015d9837fb5d1c860cc0cb9),
  [`a09bc3d`](https://github.com/tsrx-org/tsrx/commit/a09bc3dffac142c0a8adc347b0683f333b78a705),
  [`9ff7b5d`](https://github.com/tsrx-org/tsrx/commit/9ff7b5d5f80e7697896d91d5674ccccb389a890d),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`644583f`](https://github.com/tsrx-org/tsrx/commit/644583f0abf521bf04b615e1394d96a3fd1f0d35),
  [`91d958d`](https://github.com/tsrx-org/tsrx/commit/91d958de44c9e582cd66a5b66aff6bb37ff0ece2),
  [`e0c07b5`](https://github.com/tsrx-org/tsrx/commit/e0c07b55b199acc4fe05b705255e79020b500376),
  [`6b207b6`](https://github.com/tsrx-org/tsrx/commit/6b207b65e8a339d5fe301c60e72db271ffb9a572),
  [`2473538`](https://github.com/tsrx-org/tsrx/commit/247353854e918f119dafe88f6474a2738cb82ed8),
  [`5d4482f`](https://github.com/tsrx-org/tsrx/commit/5d4482fd0a1f80532780fcc6ac5f1ab712229d0d),
  [`e151432`](https://github.com/tsrx-org/tsrx/commit/e15143265338cb25e13a743d095d328e95f6dddd),
  [`18654c4`](https://github.com/tsrx-org/tsrx/commit/18654c46052d516c70b5a71c4775816574c0e452),
  [`0ca1023`](https://github.com/tsrx-org/tsrx/commit/0ca10232569e9beaad7d1d0d53d209e6520385fa),
  [`e9330ea`](https://github.com/tsrx-org/tsrx/commit/e9330ea841e6113e10be39980aae7c0ebfd4b63a),
  [`153b526`](https://github.com/tsrx-org/tsrx/commit/153b5267ad6445abdb81f85d5ad32409d6101d7e),
  [`120b9b9`](https://github.com/tsrx-org/tsrx/commit/120b9b9fce954685257ba5cfee6a115c0e21347c),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`6f1e46b`](https://github.com/tsrx-org/tsrx/commit/6f1e46b54d10b33d656f02bf91aa69132bd187d6),
  [`190f797`](https://github.com/tsrx-org/tsrx/commit/190f7970cf968c978b3e5df37b4e3a97c4e7efa5),
  [`384972f`](https://github.com/tsrx-org/tsrx/commit/384972fcdd5eaeb09b92a852bb3d9ee186689286),
  [`0ee439a`](https://github.com/tsrx-org/tsrx/commit/0ee439a5d94e071ecae594229f61e9b5ee022296),
  [`56dd6f5`](https://github.com/tsrx-org/tsrx/commit/56dd6f573f9c7c822db9d33313317bed16f7fa45),
  [`1589310`](https://github.com/tsrx-org/tsrx/commit/1589310147fa30e065a10199e75092813ed4bb53),
  [`07e262a`](https://github.com/tsrx-org/tsrx/commit/07e262afedaf6cf614ae78dc9649437ce34d66ef),
  [`14a664d`](https://github.com/tsrx-org/tsrx/commit/14a664d8485a89c9cece8cc2080266cd89cc1329),
  [`f762c09`](https://github.com/tsrx-org/tsrx/commit/f762c09eea9f1071663bdc9d90524f21250132ff),
  [`c49216e`](https://github.com/tsrx-org/tsrx/commit/c49216e86d15b68c4d84f8763691418d74ad8744),
  [`fb35a0b`](https://github.com/tsrx-org/tsrx/commit/fb35a0bf5bbea972889e2024b535d0fee3227856),
  [`1e58a65`](https://github.com/tsrx-org/tsrx/commit/1e58a65f2be6ff7d3aee1f4bff521d172b997159),
  [`aea883a`](https://github.com/tsrx-org/tsrx/commit/aea883a7ec7632ff467b9864052592ae948544b1),
  [`c19818c`](https://github.com/tsrx-org/tsrx/commit/c19818ce37642c4508fb2ffd41a8325367d46c36),
  [`ab5a0ff`](https://github.com/tsrx-org/tsrx/commit/ab5a0ff13138746ade811808f27f52d34668ae3f),
  [`00a238c`](https://github.com/tsrx-org/tsrx/commit/00a238cc95013ca90e1fc2bd5fbb47b80c942664),
  [`00a238c`](https://github.com/tsrx-org/tsrx/commit/00a238cc95013ca90e1fc2bd5fbb47b80c942664),
  [`04ef167`](https://github.com/tsrx-org/tsrx/commit/04ef16724d4c3d0a85cebef45fbd081673987fa0),
  [`41739c6`](https://github.com/tsrx-org/tsrx/commit/41739c6263df8ea48228c78a41c1e53d13bb4ec4),
  [`0246e95`](https://github.com/tsrx-org/tsrx/commit/0246e95f983c2efd83e3e99100d00a5ba24c9233)]:
  - @tsrx/react@0.5.0
  - @tsrx/preact@0.4.0
  - @tsrx/vue@0.4.0
  - @tsrx/content-mapper@0.1.3
  - @tsrx/solid@0.4.0

## 0.6.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.2
  - @tsrx/preact@0.3.5
  - @tsrx/react@0.4.5
  - @tsrx/solid@0.3.5
  - @tsrx/vue@0.3.5

## 0.6.2

### Patch Changes

- [#1022](https://github.com/tsrx-org/tsrx/pull/1022)
  [`7accf3c`](https://github.com/tsrx-org/tsrx/commit/7accf3c7fb0d56288827c1804a2d2c1fd1120bff)
  Thanks [@leonidaz](https://github.com/leonidaz)! - On TypeScript 5.9 and 6,
  **Organize Imports**, **Sort Imports** and **Remove Unused Imports** now change
  `.tsrx` files. Before, they did nothing. The quick fix that removes an unused
  import, **Fix All** for unused imports, and the auto-import quick fix that adds
  a new import line now work in `.tsrx` files too.

  When an import does not end with `;`, the warning for an unused import now shows
  in `.tsrx` files on TypeScript 5.9 and 6. Before, it did not show.

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.2
  - @tsrx/preact@0.3.4
  - @tsrx/react@0.4.4
  - @tsrx/solid@0.3.4
  - @tsrx/vue@0.3.4

## 0.6.1

### Patch Changes

- [#1011](https://github.com/tsrx-org/tsrx/pull/1011)
  [`4c627a3`](https://github.com/tsrx-org/tsrx/commit/4c627a3368e0b2b84ff778c88b9eb34cedb2d6b4)
  Thanks [@leonidaz](https://github.com/leonidaz)! - When an editor starts the
  server without choosing a backend (Zed, Neovim, Sublime Text, IntelliJ), the
  server now uses the project's `typescript`: it looks for
  `node_modules/typescript` in each open workspace folder and its parent folders,
  then next to the server. The `typescript.tsdk` initialization option still comes
  first. Any version below 7 works. When it finds no `typescript`, or finds
  TypeScript 7, the server still starts without TypeScript features and shows one
  warning that says what it found and what to do, instead of refusing to start.

  `typescript` is now an optional peer dependency of `@tsrx/language-server` and
  `@tsrx/typescript-plugin`, so npm and pnpm no longer install one with them: a
  global install, or the copy an editor installs into its own folder, used to get
  a TypeScript 7 nightly, which the server cannot run. Without a `typescript`,
  `tsrx-tsc` now says to install one.

- Updated dependencies []:
  - @tsrx/content-mapper@0.1.2

## 0.6.0

### Minor Changes

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The native TypeScript 7 path
  needs no other TypeScript. `@tsrx/typescript-plugin` now reads `tsconfig.json`
  (with `jsonc-parser`) and resolves `extends` entries and compiler packages
  itself (the rules of get-tsconfig's resolver, with `resolve-pkg-maps` for
  `exports`) instead of through TypeScript's JavaScript API, and detects
  `import.meta.env.platform` flags without TypeScript's scanner; TypeScript is
  only loaded by the classic path (`tsrx-tsc`, the tsserver plugin, the language
  server's `classic` backend). `@tsrx/content-mapper` drops its `typescript`
  dependency and starts about three times faster;
  `@tsrx/language-server --typescript-backend=native` runs on Volar's plain
  project host and loads no TypeScript, so a project whose only `typescript` is
  the native compiler's launcher package works in every editor. Both are tested
  with the `typescript` package forbidden.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add `@tsrx/content-mapper`, a
  TypeScript 7 content mapper that type-checks `.tsrx` files under native
  `tsc --runExternalCode`; factor the type-only transform out of the Volar plugin
  into `@tsrx/typescript-plugin/src/transform.js`, and drop the unused
  `suppressedDiagnostics` mapping metadata, and blank `<script>` bodies in the
  generated TSX (they are checked as embedded scripts) so a `<` inside one no
  longer parses as a JSX tag. Migration and rollback steps, the compatibility
  matrix against the classic path, and benchmarks are in
  `packages/content-mapper/ROLLOUT.md`, `COMPATIBILITY.md` and `BENCHMARKS.md`.
  `<script>` bodies are no longer separate supplemental `.mts` outputs: the shared
  transform appends each body to the generated TSX as a block statement, mapped
  back to the source, and hoists a `<script type="module">` body's `import`
  declarations to module level in front of it (its `export` syntax is blanked in
  place, since nothing can import an inline script, and top-level `await` stays
  valid). Composite (`--build`) projects therefore accept `.tsrx` files with
  `<script>` bodies (the TS6307 limitation is gone), and `--declaration` emits no
  `*.tsrx.<n>.d.mts` files. Verbatim spans now also cover the identical whitespace
  that follows them, so edits that end at the start of the next line (Organize
  Imports, Sort Imports, Remove Unused Imports) map and apply instead of being
  dropped by TypeScript 7.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - `tsrx-tsc` runs on
  TypeScript 7. When the installed `typescript` is a 7.1 nightly with the
  content-mapper protocol (`7.1.0-dev.20260923.1` or newer), the command finds the
  native compiler through the launcher's platform package and runs it with
  `--runExternalCode`, so `.tsrx` files are type-checked through
  `@tsrx/content-mapper` (now an optional peer dependency) and one `package.json`
  script serves TypeScript 5.9, 6 and 7. It refuses to run a project whose
  `tsconfig.json` (through `extends`) declares no content mapper for `.tsrx`
  rather than let TypeScript skip those files, and explains a TypeScript 7 build
  without the protocol (the stable 7.0 releases, earlier nightlies) instead of
  failing on the package's export map.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The tsserver plugin drops
  TypeScript's diagnostics for a `.tsrx` file while that file has a fatal TSRX
  compile error, as the classic language server's diagnostic filter always did: in
  that state the generated code is the raw source, so those diagnostics were noise
  beside the compile error the TSRX language server (or `@tsrx/content-mapper` on
  TypeScript 7) reports. The VS Code extension now hands this plugin to VS Code's
  own tsserver, so VS Code needs no tsconfig `plugins` entry; the entry remains
  for other editors' TypeScript servers.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Support TypeScript 6: the
  `typescript` peer dependency range of `@tsrx/typescript-plugin` and
  `@tsrx/language-server` is now `^5.9.3 || ^6.0.0 || ^7.1.0-dev.20260923.1` (the
  classic path passes its whole test suite on 6.0.3; TypeScript 7 is for
  `tsrx-tsc` and the language server's native backend). `@tsrx/content-mapper`
  declares that range as its own dependency, so a project whose `typescript` is
  the native TypeScript 7 package (a launcher without a JavaScript API) can still
  run the mapper. `tsrx-tsc`, the language server and the mapper now stop with an
  explanation when they resolve a TypeScript 7 package instead of failing on its
  export map. The mapper documents its minimum TypeScript build
  (`7.1.0-dev.20260923.1`, the first nightly whose `tsc --watch` recompiles; the
  stable 7.0 line has no content-mapper protocol), and the test suite runs against
  another build through `TSRX_NATIVE_TSC`. The TypeScript 7 messages of `tsrx-tsc`
  and the language server say that TypeScript 7 support is not complete and link
  tsrx-org/tsrx#136, which tracks the gaps. `<script>` bodies are type-checked as
  blocks appended to the generated TSX on every path, including tsserver through
  the plugin, instead of as extra service scripts that only the language server
  could register.

### Patch Changes

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - **Go to Source Definition**
  now works in `.tsrx` files with VS Code's own TypeScript (5.9 or 6). Like Go to
  Definition, it opens a symbol's definition, but it goes past a `.d.ts` file to
  the JavaScript behind it: `useState` opens React's JavaScript, not
  `@types/react`. Before, the command only ran Go to Definition. VS Code's own Go
  to Source Definition runs only in TypeScript and JavaScript files.

  `@tsrx/typescript-plugin` adds the request the extension sends,
  `_tsrx:findSourceDefinition`, and fixes tsserver's `findSourceDefinition` for
  `.tsrx` files. It used to fail with "Debug Failure. Script kind should match
  provided ScriptKind" for a symbol from a library: tsserver checks the library in
  a helper project without plugins, which read the `.tsrx` file as plain
  TypeScript. The plugin now sets up that helper project too.

  With TypeScript 7, the command opens the definition and says that Go to Source
  Definition does not work in `.tsrx` files yet: `tsc --lsp` can answer the
  request, but the TypeScript 7 extension runs its command only in TypeScript and
  JavaScript files (microsoft/TypeScript#64576).

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The tsserver plugin now
  answers TypeScript's closing-tag request (`getJsxClosingTagAtPosition`) for
  `.tsrx` files by mapping the typed position into the generated code. Volar's
  language-service proxy leaves this request out, so tsserver used to read the
  `.tsrx` position against the generated TSX and find nothing. Editors that close
  JSX tags through tsserver, such as VS Code's built-in TypeScript
  (`js/ts.autoClosingTags.enabled`), now close tags in `.tsrx` files too.
- Updated dependencies
  [[`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`5abd474`](https://github.com/tsrx-org/tsrx/commit/5abd474b108bdd780cece1e88e02ccfec265aad4),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`f518cb9`](https://github.com/tsrx-org/tsrx/commit/f518cb91a120e8a368cece21efbc954135f99dfe),
  [`12803d3`](https://github.com/tsrx-org/tsrx/commit/12803d3da7a8fddfbd9ec783213310e3e6520fff)]:
  - @tsrx/content-mapper@0.1.2
  - @tsrx/vue@0.3.3
  - @tsrx/solid@0.3.3
  - @tsrx/preact@0.3.3
  - @tsrx/react@0.4.3

## 0.5.2

### Patch Changes

- Updated dependencies
  [[`a836f17`](https://github.com/tsrx-org/tsrx/commit/a836f1730d868f4a06b6de019d5c6ff1112db34e)]:
  - @tsrx/solid@0.3.2
  - @tsrx/preact@0.3.2
  - @tsrx/react@0.4.2
  - @tsrx/vue@0.3.2

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.3.1
  - @tsrx/react@0.4.1
  - @tsrx/solid@0.3.1
  - @tsrx/vue@0.3.1

## 0.5.0

### Patch Changes

- [#790](https://github.com/tsrx-org/tsrx/pull/790)
  [`c70964d`](https://github.com/tsrx-org/tsrx/commit/c70964d76055f1bea742bc15b66044042ef5bfcd)
  Thanks [@leonidaz](https://github.com/leonidaz)! - A `<script>` element is raw
  text, like `<style>`, in templates and in plain JSX. Its body is `content`,
  taken as written, and the element has no children: the `JSXText` child that
  mirrored the body is gone. None of JSX text's rules apply to the body: comments,
  `<`, `>`, character references, and line breaks stay as written, and
  `<script>{code}</script>` is a script whose text is `{code}`, not an expression
  container.

  Each target now outputs the body in the form that renders it exactly, on the
  client and in server HTML:

  - React: `<script>{"…"}</script>`, a string child.
  - Preact and Hono: `<script dangerouslySetInnerHTML={{ __html: "…" }} />`.
  - Solid: `<script innerHTML={"…"} />`.
  - Vue: `<script v-html={"…"} />`.

  Before, the body compiled to JSX text: its lines were joined, so a `// c` line
  commented out the rest of the script, and `&amp;` rendered `&`. In Solid and
  Vue, a `<` rendered `&lt;`. `<script>{code}</script>` threw
  `ReferenceError: code is not defined`. Whether a script runs is still each
  target's decision: a client render runs it in Preact and `hono/jsx/dom`, not in
  React, Solid, and Vue, and server HTML runs it.

  A body ends where HTML ends it: at `</script`, optional whitespace, and `>`, so
  `</script >` closes it. Any other `</script` in the body, in any letter case
  (`</SCRIPT>`), is the `tsrx-script-end-tag-in-body` error, with a hint to write
  `<\/script`. A body of only whitespace outputs an empty script.

  The TypeScript plugin's fallback for a file that doesn't compile ends a body
  where the parser does.

- Updated dependencies
  [[`9cfadf4`](https://github.com/tsrx-org/tsrx/commit/9cfadf4c00dfee8cf546fe1ddbb68cda039d06a1),
  [`21bb71e`](https://github.com/tsrx-org/tsrx/commit/21bb71eb3ce94d0ba187b59bf5df9f7902582a49),
  [`c70964d`](https://github.com/tsrx-org/tsrx/commit/c70964d76055f1bea742bc15b66044042ef5bfcd)]:
  - @tsrx/solid@0.3.0
  - @tsrx/vue@0.3.0
  - @tsrx/react@0.4.0
  - @tsrx/preact@0.3.0

## 0.4.12

### Patch Changes

- Updated dependencies
  [[`baaad3d`](https://github.com/tsrx-org/tsrx/commit/baaad3db8a5ec9add8c584351c2d2040bdee6f49)]:
  - @tsrx/solid@0.2.9
  - @tsrx/preact@0.2.9
  - @tsrx/react@0.3.9
  - @tsrx/vue@0.2.9

## 0.4.11

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.8
  - @tsrx/react@0.3.8
  - @tsrx/solid@0.2.8
  - @tsrx/vue@0.2.8

## 0.4.10

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.7
  - @tsrx/react@0.3.7
  - @tsrx/solid@0.2.7
  - @tsrx/vue@0.2.7

## 0.4.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.6
  - @tsrx/react@0.3.6
  - @tsrx/solid@0.2.6
  - @tsrx/vue@0.2.6

## 0.4.8

### Patch Changes

- Updated dependencies
  [[`8916c70`](https://github.com/tsrx-org/tsrx/commit/8916c7091156023e716c0d75f0be4a8465c6d5c4),
  [`69b5a33`](https://github.com/tsrx-org/tsrx/commit/69b5a3359edc09ec90b16a721f2f00909f3e4f21)]:
  - @tsrx/react@0.3.5
  - @tsrx/preact@0.2.5
  - @tsrx/solid@0.2.5
  - @tsrx/vue@0.2.5

## 0.4.7

No changes in this release.

## 0.4.6

### Patch Changes

- [#133](https://github.com/tsrx-org/tsrx/pull/133)
  [`bfb0373`](https://github.com/tsrx-org/tsrx/commit/bfb037311255466297af01fb17bfaa262de8dd00)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix `tsrx-tsc` under Deno
  using `node:module` load hooks so Volar's TypeScript CLI patch is applied. This
  enables `.tsrx` imports and type checking without a custom loader workaround or
  deprecated `require.extensions` hooks.
- Updated dependencies []:
  - @tsrx/preact@0.2.4
  - @tsrx/react@0.3.4
  - @tsrx/solid@0.2.4
  - @tsrx/vue@0.2.4

## 0.4.5

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.3
  - @tsrx/react@0.3.3
  - @tsrx/solid@0.2.3
  - @tsrx/vue@0.2.3

## 0.4.4

### Patch Changes

- [#92](https://github.com/tsrx-org/tsrx/pull/92)
  [`0e3f36f`](https://github.com/tsrx-org/tsrx/commit/0e3f36fb824e3fa7a74f3464b24a36679052872d)
  Thanks [@kotarotaniguchi0523](https://github.com/kotarotaniguchi0523)! - Add
  Hono server and DOM compiler targets with Vite and Bun integrations. The
  compilers and build integrations support the shared compile-time platform flags;
  DOM editor selection remains explicit, and DOM async-component validation stays
  conservative and same-module.

  Respect later object-property overrides during DOM async-component validation,
  and add server/DOM targets and supported examples to the website playground.

## 0.4.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.2
  - @tsrx/react@0.3.2
  - @tsrx/solid@0.2.2
  - @tsrx/vue@0.2.2

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.2.1
  - @tsrx/react@0.3.1
  - @tsrx/solid@0.2.1
  - @tsrx/vue@0.2.1

## 0.4.1

### Patch Changes

- [#114](https://github.com/tsrx-org/tsrx/pull/114)
  [`f1c2828`](https://github.com/tsrx-org/tsrx/commit/f1c2828b2747b705b02a25f789055c36ead1fd20)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Update the optional
  `@tsrx/ripple` compiler peer dependency to `^0.2.0`, aligning with
  [Ripple's release PR #1456](https://github.com/Ripple-TS/ripple/pull/1456). The
  workspace also updates `ripple`, `@ripple-ts/vite-plugin`, and
  `@ripple-ts/adapter-node` to `^0.4.0`.

## 0.4.0

### Patch Changes

- Updated dependencies
  [[`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99)]:
  - @tsrx/react@0.3.0
  - @tsrx/preact@0.2.0
  - @tsrx/solid@0.2.0
  - @tsrx/vue@0.2.0

## 0.3.138

### Patch Changes

- [#98](https://github.com/tsrx-org/tsrx/pull/98)
  [`727d17f`](https://github.com/tsrx-org/tsrx/commit/727d17f1e535f68dc5e4478920f2de7ab71a3822)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add validated web, iOS, and
  Android compile-time platform flags, early ordinary-if specialization for TSRX
  source and virtual TypeScript, automatic inherited/project-referenced tsconfig
  resolution, and matching definitions across every in-repo Vite, Rspack,
  Turbopack, and Bun integration, with conflict checks and chained source maps.

- Updated dependencies
  [[`727d17f`](https://github.com/tsrx-org/tsrx/commit/727d17f1e535f68dc5e4478920f2de7ab71a3822)]:
  - @tsrx/react@0.2.71
  - @tsrx/preact@0.1.71
  - @tsrx/solid@0.1.71
  - @tsrx/vue@0.1.71

## 0.3.137

## 0.3.136

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.70
  - @tsrx/react@0.2.70
  - @tsrx/solid@0.1.70
  - @tsrx/vue@0.1.70

## 0.3.135

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.69
  - @tsrx/react@0.2.69
  - @tsrx/solid@0.1.69
  - @tsrx/vue@0.1.69

## 0.3.134

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.68
  - @tsrx/react@0.2.68
  - @tsrx/solid@0.1.68
  - @tsrx/vue@0.1.68

## 0.3.133

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.67
  - @tsrx/react@0.2.67
  - @tsrx/solid@0.1.67
  - @tsrx/vue@0.1.67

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

- Updated dependencies []:
  - @tsrx/preact@0.1.66
  - @tsrx/react@0.2.66
  - @tsrx/solid@0.1.66
  - @tsrx/vue@0.1.66

## 0.3.131

### Patch Changes

- [#54](https://github.com/tsrx-org/tsrx/pull/54)
  [`0023a55`](https://github.com/tsrx-org/tsrx/commit/0023a55f9fb8394c8af44d9623a5c978d7cb39d0)
  Thanks [@brenelz](https://github.com/brenelz)! - Fix the language server
  dropping the ES standard library when a project's `tsconfig.json` omits `lib`.
  Omitted library configuration is now left unset so TypeScript selects the
  target's default library through the active language-service host, while
  explicit `lib: []` and `noLib` configurations retain their intended semantics.

## 0.3.130

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.65
  - @tsrx/react@0.2.65
  - @tsrx/solid@0.1.65
  - @tsrx/vue@0.1.65

## 0.3.129

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.64
  - @tsrx/react@0.2.64
  - @tsrx/solid@0.1.64
  - @tsrx/vue@0.1.64

## 0.3.128

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.63
  - @tsrx/react@0.2.63
  - @tsrx/solid@0.1.63
  - @tsrx/vue@0.1.63

## 0.3.127

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.62
  - @tsrx/react@0.2.62
  - @tsrx/solid@0.1.62
  - @tsrx/vue@0.1.62

## 0.3.126

### Patch Changes

- [`16a87b2`](https://github.com/tsrx-org/tsrx/commit/16a87b205dc75ce20aa06a1706b603bc4ebb9bcd)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Remove deprecated
  Ripple-named compatibility aliases from the target-neutral compiler and language
  tooling. Ripple remains supported as an explicitly detected compiler target with
  target-gated runtime completions.
- Updated dependencies []:
  - @tsrx/preact@0.1.61
  - @tsrx/react@0.2.61
  - @tsrx/solid@0.1.61
  - @tsrx/vue@0.1.61

## 0.3.124

## 0.3.123

## 0.3.122

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.60
  - @tsrx/react@0.2.60
  - @tsrx/ripple@0.1.61
  - @tsrx/solid@0.1.60
  - @tsrx/vue@0.1.60

## 0.3.121

### Patch Changes

- Updated dependencies
  [[`2aa2b6f`](https://github.com/Ripple-TS/ripple/commit/2aa2b6f4beff43b61badd1fb7d11433e9e4f52b3),
  [`6d3417e`](https://github.com/Ripple-TS/ripple/commit/6d3417eb3852a9f0085b273f07079a3b12323712)]:
  - @tsrx/react@0.2.59
  - @tsrx/preact@0.1.59
  - @tsrx/solid@0.1.59
  - @tsrx/vue@0.1.59
  - @tsrx/ripple@0.1.60

## 0.3.120

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.58
  - @tsrx/react@0.2.58
  - @tsrx/ripple@0.1.59
  - @tsrx/solid@0.1.58
  - @tsrx/vue@0.1.58

## 0.3.119

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.57
  - @tsrx/react@0.2.57
  - @tsrx/ripple@0.1.58
  - @tsrx/solid@0.1.57
  - @tsrx/vue@0.1.57

## 0.3.118

### Patch Changes

- Updated dependencies
  [[`f03a5af`](https://github.com/Ripple-TS/ripple/commit/f03a5af4c455135767a959f6b45eb3ddb7fadd8f)]:
  - @tsrx/ripple@0.1.57
  - @tsrx/preact@0.1.56
  - @tsrx/react@0.2.56
  - @tsrx/solid@0.1.56
  - @tsrx/vue@0.1.56

## 0.3.117

### Patch Changes

- [#1408](https://github.com/Ripple-TS/ripple/pull/1408)
  [`cd97962`](https://github.com/Ripple-TS/ripple/commit/cd97962752b42ac12b66dc98f0489f3918d63dba)
  Thanks [@leonidaz](https://github.com/leonidaz)! - fix: detect the published
  Octane compiler under `dist/`, and rename `RIPPLE_DEBUG` to `TSRX_DEBUG`

  Automatic compiler detection only probed `octane/src/compiler/volar.js`, a path
  that published `octane` releases do not ship — they contain `dist/` and expose
  the compiler as `octane/compiler/volar`. Every `.tsrx` file in an Octane project
  therefore reported `Ripple compiler not found` and was parsed as plain
  TypeScript unless the project declared
  `"tsrx": { "compiler": "octane/compiler/volar" }` by hand.

  Candidates can now list several entry paths, and Octane probes
  `dist/compiler/volar.js` first, falling back to `src/compiler/volar.js` for
  source checkouts.

  The debug logging environment variable is now `TSRX_DEBUG` instead of
  `RIPPLE_DEBUG`. The old name is no longer read, so anything that sets it —
  scripts, launch configs, CI — needs updating to keep verbose language-tooling
  logs.

- Updated dependencies []:
  - @tsrx/preact@0.1.55
  - @tsrx/react@0.2.55
  - @tsrx/ripple@0.1.56
  - @tsrx/solid@0.1.55
  - @tsrx/vue@0.1.55

## 0.3.116

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.54
  - @tsrx/react@0.2.54
  - @tsrx/ripple@0.1.55
  - @tsrx/solid@0.1.54
  - @tsrx/vue@0.1.54

## 0.3.115

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.53
  - @tsrx/react@0.2.53
  - @tsrx/ripple@0.1.54
  - @tsrx/solid@0.1.53
  - @tsrx/vue@0.1.53

## 0.3.114

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.52
  - @tsrx/react@0.2.52
  - @tsrx/ripple@0.1.53
  - @tsrx/solid@0.1.52
  - @tsrx/vue@0.1.52

## 0.3.113

### Patch Changes

- Updated dependencies
  [[`6025176`](https://github.com/Ripple-TS/ripple/commit/6025176000cafa50d924add8e9a878fe37c0c22b),
  [`6025176`](https://github.com/Ripple-TS/ripple/commit/6025176000cafa50d924add8e9a878fe37c0c22b),
  [`6eaa2f3`](https://github.com/Ripple-TS/ripple/commit/6eaa2f3e6cd18973d57df06eae770313dd061a1a),
  [`6025176`](https://github.com/Ripple-TS/ripple/commit/6025176000cafa50d924add8e9a878fe37c0c22b),
  [`9ffd4ba`](https://github.com/Ripple-TS/ripple/commit/9ffd4ba3e5982acb79a02efe0379abdc14c092a1)]:
  - @tsrx/ripple@0.1.52
  - @tsrx/preact@0.1.51
  - @tsrx/react@0.2.51
  - @tsrx/solid@0.1.51
  - @tsrx/vue@0.1.51

## 0.3.112

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.50
  - @tsrx/react@0.2.50
  - @tsrx/ripple@0.1.51
  - @tsrx/solid@0.1.50
  - @tsrx/vue@0.1.50

## 0.3.111

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.49
  - @tsrx/react@0.2.49
  - @tsrx/ripple@0.1.50
  - @tsrx/solid@0.1.49
  - @tsrx/vue@0.1.49

## 0.3.110

### Patch Changes

- Updated dependencies
  [[`81859da`](https://github.com/Ripple-TS/ripple/commit/81859da03464b8865304c70ea2b8b1245018af2c)]:
  - @tsrx/ripple@0.1.49
  - @tsrx/react@0.2.48
  - @tsrx/preact@0.1.48
  - @tsrx/solid@0.1.48
  - @tsrx/vue@0.1.48

## 0.3.109

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.47
  - @tsrx/react@0.2.47
  - @tsrx/ripple@0.1.48
  - @tsrx/solid@0.1.47
  - @tsrx/vue@0.1.47

## 0.3.108

## 0.3.107

### Patch Changes

- Updated dependencies
  [[`21a43da`](https://github.com/Ripple-TS/ripple/commit/21a43da09713f28c5d2ae73633e5ca56e4cd8d1f)]:
  - @tsrx/ripple@0.1.47
  - @tsrx/react@0.2.46
  - @tsrx/preact@0.1.46
  - @tsrx/solid@0.1.46
  - @tsrx/vue@0.1.46

## 0.3.106

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.45
  - @tsrx/react@0.2.45
  - @tsrx/ripple@0.1.46
  - @tsrx/solid@0.1.45
  - @tsrx/vue@0.1.45

## 0.3.105

### Patch Changes

- [#1365](https://github.com/Ripple-TS/ripple/pull/1365)
  [`8c7ffb6`](https://github.com/Ripple-TS/ripple/commit/8c7ffb6cdbd81f8c730a9467806b03462b009800)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Reload Volar projects for
  nested and shared TypeScript config changes, restart the language server when
  package state can replace the ESM compiler graph, and refresh cached type
  definitions when they change.

- [#1364](https://github.com/Ripple-TS/ripple/pull/1364)
  [`8ed16ac`](https://github.com/Ripple-TS/ripple/commit/8ed16ac57a3fa30c0d0ec81729dd2d64df0e6f1b)
  Thanks [@thejackshelton](https://github.com/thejackshelton)! - Resolve
  bare-package TSRX compiler declarations through the active TypeScript project's
  explicit `extends` chain, including transitive, array, JSONC, and package-based
  configs. The nearest tsconfig is used only when project context is unavailable.
  Child and later declarations override inherited values, resolution starts from
  the config that supplied the effective declaration, and nested projects do not
  inherit unrelated ancestor configs. Compiler declarations remain trimmed and
  protected by the fail-closed npm package specifier allowlist. Unresolved
  inheritance hard-stops unless a valid declaration in the owning or a
  higher-precedence config overrides the missing base; malformed or effectively
  invalid declarations also hard-stop, while malformed readable config chains
  without `tsrx` intent warn and preserve candidate resolution. Missing relative
  bases are tracked so creating them refreshes the project automatically, and
  missing declared compiler packages are retried so tsserver can recover after
  installation.

## 0.3.104

## 0.3.103

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.44
  - @tsrx/react@0.2.44
  - @tsrx/ripple@0.1.45
  - @tsrx/solid@0.1.44
  - @tsrx/vue@0.1.44

## 0.3.102

## 0.3.101

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.43
  - @tsrx/react@0.2.43
  - @tsrx/ripple@0.1.44
  - @tsrx/solid@0.1.43
  - @tsrx/vue@0.1.43

## 0.3.100

### Patch Changes

- Updated dependencies
  [[`b36ec19`](https://github.com/Ripple-TS/ripple/commit/b36ec1930764f447585a6c31c17bc63b3596511a)]:
  - @tsrx/preact@0.1.42
  - @tsrx/ripple@0.1.43
  - @tsrx/react@0.2.42
  - @tsrx/solid@0.1.42
  - @tsrx/vue@0.1.42

## 0.3.99

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.41
  - @tsrx/react@0.2.41
  - @tsrx/ripple@0.1.42
  - @tsrx/solid@0.1.41
  - @tsrx/vue@0.1.41

## 0.3.98

### Patch Changes

- [#1348](https://github.com/Ripple-TS/ripple/pull/1348)
  [`4fe5134`](https://github.com/Ripple-TS/ripple/commit/4fe5134732d7a222425cf73a1d31b815384e9202)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Support the octane tsrx
  target: resolve octane projects to the compiler entry inside the `octane`
  package (`src/compiler/volar.js`, via a new optional per-candidate entry path),
  and normalize its camelCase `compileToVolarMappings` export to the plugin's
  `compile_to_volar_mappings` contract so already-published octane versions work
  in both the editor plugin and `tsrx-tsc`. Also stop `tsrx-tsc` runs from warning
  `getExtraServiceScripts() is not available` once per file.

## 0.3.97

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.40
  - @tsrx/react@0.2.40
  - @tsrx/ripple@0.1.41
  - @tsrx/solid@0.1.40
  - @tsrx/vue@0.1.40

## 0.3.96

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.39
  - @tsrx/react@0.2.39
  - @tsrx/ripple@0.1.40
  - @tsrx/solid@0.1.39
  - @tsrx/vue@0.1.39

## 0.3.95

## 0.3.94

### Patch Changes

- [#1333](https://github.com/Ripple-TS/ripple/pull/1333)
  [`78502e4`](https://github.com/Ripple-TS/ripple/commit/78502e46929df2165d288dbb2483f48e9254ef35)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Treat `<script>…</script>` as
  a raw-text element (like `<style>`) so its body can contain real JS/TS —
  including markup-significant characters such as `<`, `{`, and `}` — instead of
  being parsed as template markup. The body is captured verbatim on the element's
  `content`.

  Editors now get embedded TypeScript intellisense inside `<script>` bodies
  (type-aware completions, hover, go-to-definition, and diagnostics), mapped back
  to the `.tsrx` source — the same way `<style>` bodies get embedded CSS. Every
  body is treated as TypeScript in the editor (a superset of JavaScript); the
  `type` attribute only matters to the runtime transforms. This works across all
  tsrx targets, since the parser and compiler changes live in shared core and the
  language server is target-neutral.

  The compiler emits a new `scriptMappings` array on `VolarMappingsResult`, and
  every target renders the inline raw-text `<script>` body verbatim (the parser
  mirrors the body as a text child for generic element paths; the Ripple client
  and server inject it as the script's text content). The Prettier plugin formats
  the body as JavaScript/TypeScript in a block layout, the same way `<style>`
  bodies are formatted as CSS.

- Updated dependencies
  [[`78502e4`](https://github.com/Ripple-TS/ripple/commit/78502e46929df2165d288dbb2483f48e9254ef35)]:
  - @tsrx/ripple@0.1.39
  - @tsrx/preact@0.1.38
  - @tsrx/react@0.2.38
  - @tsrx/solid@0.1.38
  - @tsrx/vue@0.1.38

## 0.3.93

## 0.3.92

## 0.3.91

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.37
  - @tsrx/react@0.2.37
  - @tsrx/ripple@0.1.38
  - @tsrx/solid@0.1.37
  - @tsrx/vue@0.1.37

## 0.3.90

### Patch Changes

- Updated dependencies
  [[`1925074`](https://github.com/Ripple-TS/ripple/commit/1925074254de0e61c8578cba136c50ea8f89cd35),
  [`1925074`](https://github.com/Ripple-TS/ripple/commit/1925074254de0e61c8578cba136c50ea8f89cd35)]:
  - @tsrx/solid@0.1.36
  - @tsrx/ripple@0.1.37
  - @tsrx/preact@0.1.36
  - @tsrx/react@0.2.36
  - @tsrx/vue@0.1.36

## 0.3.89

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.35
  - @tsrx/react@0.2.35
  - @tsrx/ripple@0.1.36
  - @tsrx/solid@0.1.35
  - @tsrx/vue@0.1.35

## 0.3.88

## 0.3.87

### Patch Changes

- Updated dependencies
  [[`cc95ffa`](https://github.com/Ripple-TS/ripple/commit/cc95ffaef3f3d3cd252176ea94308f89739f0212),
  [`6f78b7f`](https://github.com/Ripple-TS/ripple/commit/6f78b7ff5a5e1f9873a839b709f38e9506545a63)]:
  - @tsrx/ripple@0.1.35
  - @tsrx/preact@0.1.34
  - @tsrx/react@0.2.34
  - @tsrx/solid@0.1.34
  - @tsrx/vue@0.1.34

## 0.3.86

### Patch Changes

- Updated dependencies
  [[`e4e6d7b`](https://github.com/Ripple-TS/ripple/commit/e4e6d7b854786ad19a2c86276ea7e0ffb062e61a)]:
  - @tsrx/ripple@0.1.34

## 0.3.85

### Patch Changes

- Updated dependencies
  [[`ba498cd`](https://github.com/Ripple-TS/ripple/commit/ba498cde76e9f83235ce91da825f403a28441bff),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`bbe6e74`](https://github.com/Ripple-TS/ripple/commit/bbe6e7422c690558f0dfcb3abe5452d4f4cdde91),
  [`0e9f523`](https://github.com/Ripple-TS/ripple/commit/0e9f52358a615c2fc7759544e96c43dccb533c86),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`f55466b`](https://github.com/Ripple-TS/ripple/commit/f55466bde65d0cff00c0c4525af9d68ae794ffd2),
  [`bbc3843`](https://github.com/Ripple-TS/ripple/commit/bbc384387e33c538234be36c07cc4b30ef6ce136)]:
  - @tsrx/ripple@0.1.33
  - @tsrx/solid@0.1.33
  - @tsrx/preact@0.1.33
  - @tsrx/react@0.2.33
  - @tsrx/vue@0.1.33

## 0.3.84

### Patch Changes

- Updated dependencies
  [[`cc3176b`](https://github.com/Ripple-TS/ripple/commit/cc3176b4e40021021986830bdfa3295530715432)]:
  - @tsrx/ripple@0.1.32
  - @tsrx/preact@0.1.32
  - @tsrx/react@0.2.32
  - @tsrx/solid@0.1.32
  - @tsrx/vue@0.1.32

## 0.3.83

### Patch Changes

- Updated dependencies
  [[`3d93339`](https://github.com/Ripple-TS/ripple/commit/3d93339e851818b547c43c29c8965700c069b037),
  [`5646eb4`](https://github.com/Ripple-TS/ripple/commit/5646eb4e4c101b34100acf30ea57ad4065a47720),
  [`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e),
  [`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e)]:
  - @tsrx/ripple@0.1.31
  - @tsrx/react@0.2.31
  - @tsrx/preact@0.1.31
  - @tsrx/solid@0.1.31
  - @tsrx/vue@0.1.31

## 0.3.82

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.30
  - @tsrx/react@0.2.30
  - @tsrx/ripple@0.1.30
  - @tsrx/solid@0.1.30
  - @tsrx/vue@0.1.30

## 0.3.81

### Patch Changes

- Updated dependencies
  [[`3b6fb73`](https://github.com/Ripple-TS/ripple/commit/3b6fb73170d4ad6a383befdda951ce0da4fcbb46),
  [`1c645c8`](https://github.com/Ripple-TS/ripple/commit/1c645c8f854df23bb1271b3402d1885616b525cd),
  [`b1256fd`](https://github.com/Ripple-TS/ripple/commit/b1256fdb5bf279ee7dd20bf1a71dcfccc47e279c)]:
  - @tsrx/ripple@0.1.29
  - @tsrx/react@0.2.29
  - @tsrx/preact@0.1.29
  - @tsrx/solid@0.1.29
  - @tsrx/vue@0.1.29

## 0.3.80

### Patch Changes

- Updated dependencies
  [[`4af2591`](https://github.com/Ripple-TS/ripple/commit/4af259139d118a27d177531aa6a21435a3f3a015),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482)]:
  - @tsrx/ripple@0.1.28
  - @tsrx/react@0.2.28
  - @tsrx/preact@0.1.28
  - @tsrx/vue@0.1.28
  - @tsrx/solid@0.1.28

## 0.3.79

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.27
  - @tsrx/react@0.2.27
  - @tsrx/ripple@0.1.27
  - @tsrx/solid@0.1.27
  - @tsrx/vue@0.1.27

## 0.3.78

### Patch Changes

- Updated dependencies
  [[`92982ee`](https://github.com/Ripple-TS/ripple/commit/92982ee5cd2e6d971b5b650ec1df70483c9716aa),
  [`92982ee`](https://github.com/Ripple-TS/ripple/commit/92982ee5cd2e6d971b5b650ec1df70483c9716aa),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9)]:
  - @tsrx/ripple@0.1.26
  - @tsrx/react@0.2.26
  - @tsrx/preact@0.1.26
  - @tsrx/solid@0.1.26
  - @tsrx/vue@0.1.26

## 0.3.77

### Patch Changes

- Updated dependencies
  [[`1693c9e`](https://github.com/Ripple-TS/ripple/commit/1693c9e6daf1421e71171fe3c50e37adfc858b69)]:
  - @tsrx/react@0.2.25
  - @tsrx/preact@0.1.25
  - @tsrx/ripple@0.1.25
  - @tsrx/solid@0.1.25
  - @tsrx/vue@0.1.25

## 0.3.76

### Patch Changes

- Updated dependencies
  [[`6fd49c9`](https://github.com/Ripple-TS/ripple/commit/6fd49c9dd737e889844e254763f66e13ea4a7241),
  [`6fd49c9`](https://github.com/Ripple-TS/ripple/commit/6fd49c9dd737e889844e254763f66e13ea4a7241)]:
  - @tsrx/ripple@0.1.24
  - @tsrx/react@0.2.24
  - @tsrx/preact@0.1.24
  - @tsrx/solid@0.1.24
  - @tsrx/vue@0.1.24

## 0.3.75

### Patch Changes

- Updated dependencies
  [[`88a254c`](https://github.com/Ripple-TS/ripple/commit/88a254c69953a5ace33bc10047f11052ec598672),
  [`4c5f992`](https://github.com/Ripple-TS/ripple/commit/4c5f992b9a11e1f26abee476a6add89f959169bc),
  [`186b3b2`](https://github.com/Ripple-TS/ripple/commit/186b3b2557761ff06c9056bf2e0b7ab8c7692477),
  [`9918c52`](https://github.com/Ripple-TS/ripple/commit/9918c52e954f2b8e1a994892e7c555e8277f2d59),
  [`461e1fb`](https://github.com/Ripple-TS/ripple/commit/461e1fb4526f15f6effb645a4291df9a758aa599)]:
  - @tsrx/ripple@0.1.23
  - @tsrx/solid@0.1.23
  - @tsrx/preact@0.1.23
  - @tsrx/react@0.2.23
  - @tsrx/vue@0.1.23

## 0.3.74

### Patch Changes

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix compile-error diagnostics
  collapsing to the top of the file when the error range has no exact mapping.
  Statements and elements are only covered by granular token mappings
  (keywords/punctuation are dropped), so a whole-statement range never matched the
  exact `findMappingBySourceRange` lookup and the Volar source map could not
  anchor an unmapped start offset. The virtual code now resolves such ranges by
  spanning the token mappings that overlap them, so diagnostics land on the right
  source line.

- Updated dependencies
  [[`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)]:
  - @tsrx/ripple@0.1.22
  - @tsrx/solid@0.1.22
  - @tsrx/vue@0.1.22
  - @tsrx/preact@0.1.22
  - @tsrx/react@0.2.22

## 0.3.73

### Patch Changes

- [#1198](https://github.com/Ripple-TS/ripple/pull/1198)
  [`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)
  Thanks [@trueadm](https://github.com/trueadm)! - Remove the unused namespaced
  TSX island feature and React bridge package.

- Updated dependencies
  [[`e738e11`](https://github.com/Ripple-TS/ripple/commit/e738e1153694f56f35cfcab8982d897d7199d85a),
  [`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21),
  [`e00f596`](https://github.com/Ripple-TS/ripple/commit/e00f5961d5668c054435c8a366ef2a6da6e4a381)]:
  - @tsrx/ripple@0.1.21
  - @tsrx/react@0.2.21
  - @tsrx/preact@0.1.21
  - @tsrx/solid@0.1.21
  - @tsrx/vue@0.1.21

## 0.3.72

### Patch Changes

- Updated dependencies
  [[`0ea87fb`](https://github.com/Ripple-TS/ripple/commit/0ea87fb3cbef21c3c00d63cc2a1f3c9f34d01c24)]:
  - @tsrx/ripple@0.1.20
  - @tsrx/solid@0.1.20
  - @tsrx/preact@0.1.20
  - @tsrx/react@0.2.20
  - @tsrx/vue@0.1.20

## 0.3.71

### Patch Changes

- Updated dependencies
  [[`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc),
  [`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc)]:
  - @tsrx/react@0.2.19
  - @tsrx/preact@0.1.19
  - @tsrx/solid@0.1.19
  - @tsrx/vue@0.1.19
  - @tsrx/ripple@0.1.19

## 0.3.70

### Patch Changes

- Updated dependencies
  [[`5c0b0ff`](https://github.com/Ripple-TS/ripple/commit/5c0b0ff031ddfb319bb048d627e2d2a2a49c1f1d)]:
  - @tsrx/react@0.2.18
  - @tsrx/preact@0.1.18
  - @tsrx/ripple@0.1.18
  - @tsrx/solid@0.1.18
  - @tsrx/vue@0.1.18

## 0.3.69

### Patch Changes

- Updated dependencies
  [[`054bd1e`](https://github.com/Ripple-TS/ripple/commit/054bd1e75347e395f6c096f8e293d1baf8e03549),
  [`054bd1e`](https://github.com/Ripple-TS/ripple/commit/054bd1e75347e395f6c096f8e293d1baf8e03549)]:
  - @tsrx/preact@0.1.17
  - @tsrx/react@0.2.17
  - @tsrx/ripple@0.1.17
  - @tsrx/solid@0.1.17
  - @tsrx/vue@0.1.17

## 0.3.68

### Patch Changes

- Updated dependencies
  [[`d045396`](https://github.com/Ripple-TS/ripple/commit/d0453962cfe1df7a98a0981b0bf3e5729195a9ae)]:
  - @tsrx/ripple@0.1.16
  - @tsrx/preact@0.1.16
  - @tsrx/react@0.2.16
  - @tsrx/solid@0.1.16
  - @tsrx/vue@0.1.16

## 0.3.67

### Patch Changes

- Updated dependencies
  [[`d083ab8`](https://github.com/Ripple-TS/ripple/commit/d083ab8e802259fa6d8b7bf9bb64d4be899848c4)]:
  - @tsrx/react@0.2.15
  - @tsrx/preact@0.1.15
  - @tsrx/solid@0.1.15
  - @tsrx/vue@0.1.15
  - @tsrx/ripple@0.1.15

## 0.3.66

### Patch Changes

- Updated dependencies
  [[`1dc0331`](https://github.com/Ripple-TS/ripple/commit/1dc0331f7b7296545ee459dc31a92057871cbb0d),
  [`bf1cb96`](https://github.com/Ripple-TS/ripple/commit/bf1cb96f2ea9b325e30f5a051c451f92659d20f9)]:
  - @tsrx/ripple@0.1.14
  - @tsrx/react@0.2.14
  - @tsrx/preact@0.1.14
  - @tsrx/solid@0.1.14
  - @tsrx/vue@0.1.14

## 0.3.65

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.13
  - @tsrx/react@0.2.13
  - @tsrx/ripple@0.1.13
  - @tsrx/solid@0.1.13
  - @tsrx/vue@0.1.13

## 0.3.64

## 0.3.63

### Patch Changes

- Updated dependencies
  [[`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04),
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04),
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04),
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04)]:
  - @tsrx/ripple@0.1.12
  - @tsrx/preact@0.1.12
  - @tsrx/react@0.2.12
  - @tsrx/solid@0.1.12
  - @tsrx/vue@0.1.12

## 0.3.62

### Patch Changes

- [#1144](https://github.com/Ripple-TS/ripple/pull/1144)
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Stop treating target
  compiler packages as bundled language-server dependencies.

## 0.3.61

### Patch Changes

- Updated dependencies
  [[`0de733f`](https://github.com/Ripple-TS/ripple/commit/0de733f05800df5d3854eb69e012e9aeaf098f8a),
  [`0de733f`](https://github.com/Ripple-TS/ripple/commit/0de733f05800df5d3854eb69e012e9aeaf098f8a)]:
  - @tsrx/vue@0.1.11
  - @tsrx/preact@0.1.11
  - @tsrx/react@0.2.11
  - @tsrx/ripple@0.1.11
  - @tsrx/solid@0.1.11

## 0.3.60

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.10
  - @tsrx/react@0.2.10
  - @tsrx/ripple@0.1.10
  - @tsrx/solid@0.1.10
  - @tsrx/vue@0.1.10

## 0.3.59

### Patch Changes

- Updated dependencies
  [[`b1d6de0`](https://github.com/Ripple-TS/ripple/commit/b1d6de05912aca4cf40af68f291851eda706140c)]:
  - @tsrx/react@0.2.9
  - @tsrx/preact@0.1.9
  - @tsrx/solid@0.1.9
  - @tsrx/vue@0.1.9
  - @tsrx/ripple@0.1.9

## 0.3.58

### Patch Changes

- [#1125](https://github.com/Ripple-TS/ripple/pull/1125)
  [`632dff5`](https://github.com/Ripple-TS/ripple/commit/632dff50ab970186b6a5b19950d1ae775cd27145)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Keep failed `tsrx-tsc`
  compilations on the raw TSRX module instead of trying the runtime `compile()`
  fallback.

- Updated dependencies
  [[`165703c`](https://github.com/Ripple-TS/ripple/commit/165703c588b52f3dc0d26c06187f21700d448693)]:
  - @tsrx/preact@0.1.8
  - @tsrx/react@0.2.8
  - @tsrx/ripple@0.1.8
  - @tsrx/solid@0.1.8
  - @tsrx/vue@0.1.8

## 0.3.57

### Patch Changes

- Updated dependencies
  [[`2b1f746`](https://github.com/Ripple-TS/ripple/commit/2b1f7469ab31713140a5baf912a19fa8eedb9234),
  [`e4a04dd`](https://github.com/Ripple-TS/ripple/commit/e4a04ddb4bbc8e21a9c7c2c65b179d764b72e4fb)]:
  - @tsrx/preact@0.1.7
  - @tsrx/react@0.2.7
  - @tsrx/vue@0.1.7
  - @tsrx/ripple@0.1.7
  - @tsrx/solid@0.1.7

## 0.3.56

### Patch Changes

- Updated dependencies
  [[`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)]:
  - @tsrx/react@0.2.6
  - @tsrx/preact@0.1.6
  - @tsrx/solid@0.1.6
  - @tsrx/vue@0.1.6
  - @tsrx/ripple@0.1.6

## 0.3.55

### Patch Changes

- Updated dependencies
  [[`de27e18`](https://github.com/Ripple-TS/ripple/commit/de27e182d002ea736aee992acca4cbf9873a307d),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`18b4aef`](https://github.com/Ripple-TS/ripple/commit/18b4aefa8127e56a9f1b3058da2d4d2172551579)]:
  - @tsrx/react@0.2.5
  - @tsrx/preact@0.1.5
  - @tsrx/solid@0.1.5
  - @tsrx/vue@0.1.5
  - @tsrx/ripple@0.1.5

## 0.3.54

### Patch Changes

- Updated dependencies
  [[`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26)]:
  - @tsrx/react@0.2.4
  - @tsrx/preact@0.1.4
  - @tsrx/ripple@0.1.4
  - @tsrx/solid@0.1.4
  - @tsrx/vue@0.1.4

## 0.3.53

### Patch Changes

- Updated dependencies
  [[`4f360f0`](https://github.com/Ripple-TS/ripple/commit/4f360f008edf61492cf85afa646c797c80a73f22),
  [`c042672`](https://github.com/Ripple-TS/ripple/commit/c04267255d35945753ca8090006622c96fa0a14f),
  [`2ae792c`](https://github.com/Ripple-TS/ripple/commit/2ae792cdca7d466e552a330ea965cefec2b1f5a5)]:
  - @tsrx/react@0.2.3
  - @tsrx/preact@0.1.3
  - @tsrx/solid@0.1.3
  - @tsrx/vue@0.1.3
  - @tsrx/ripple@0.1.3

## 0.3.52

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.1.2
  - @tsrx/react@0.2.2
  - @tsrx/ripple@0.1.2
  - @tsrx/solid@0.1.2
  - @tsrx/vue@0.1.2

## 0.3.51

### Patch Changes

- [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Patch packages currently
  versioned at 0.3.50 to fix the bump that caused major 1.0.0 release with a minor
  changeset.

- Updated dependencies []:
  - @tsrx/preact@0.1.1
  - @tsrx/react@0.2.1
  - @tsrx/ripple@0.1.1
  - @tsrx/solid@0.1.1
  - @tsrx/vue@0.1.1

## 0.3.50

### Patch Changes

- Updated dependencies
  [[`2a85e9b`](https://github.com/Ripple-TS/ripple/commit/2a85e9bb73f4d82f2bd2273c33735b4dc7b82d5f)]:
  - @tsrx/ripple@0.1.0
  - @tsrx/react@0.2.0
  - @tsrx/preact@0.1.0
  - @tsrx/solid@0.1.0
  - @tsrx/vue@0.1.0

## 0.3.49

### Patch Changes

- Updated dependencies
  [[`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471)]:
  - @tsrx/ripple@0.0.30
  - @tsrx/react@0.1.22
  - @tsrx/preact@0.0.23
  - @tsrx/solid@0.0.28
  - @tsrx/vue@0.0.23

## 0.3.48

## 0.3.47

### Patch Changes

- [#1063](https://github.com/Ripple-TS/ripple/pull/1063)
  [`a960343`](https://github.com/Ripple-TS/ripple/commit/a960343169aee906162211c502b6cc6b74e2a124)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Standardizes compile api
  across all packages, including forcing types to adhere to the standard. Adds
  more debug compile options to the playgrounds.
- Updated dependencies
  [[`eae7b40`](https://github.com/Ripple-TS/ripple/commit/eae7b4047f4d8cc7a0278fb48ffe630d73a592c6),
  [`29ac6d7`](https://github.com/Ripple-TS/ripple/commit/29ac6d757b376e4102c4c8c8d3d47f7ae3afdd00),
  [`b34b95a`](https://github.com/Ripple-TS/ripple/commit/b34b95a808ec801109d1818f4d24ae0bbc00f66b),
  [`cf60dba`](https://github.com/Ripple-TS/ripple/commit/cf60dbaf9c6be84d6e95f9c5d66b64d8927494c9),
  [`4cd0986`](https://github.com/Ripple-TS/ripple/commit/4cd0986201e960cd8544d0f789d17a217e93f954),
  [`a960343`](https://github.com/Ripple-TS/ripple/commit/a960343169aee906162211c502b6cc6b74e2a124),
  [`1d51061`](https://github.com/Ripple-TS/ripple/commit/1d51061890bc6dfc5f8e177455b91ab93977db1d)]:
  - @tsrx/react@0.1.21
  - @tsrx/preact@0.0.22
  - @tsrx/solid@0.0.27
  - @tsrx/vue@0.0.22
  - @tsrx/ripple@0.0.29

## 0.3.46

### Patch Changes

- Updated dependencies
  [[`8125c73`](https://github.com/Ripple-TS/ripple/commit/8125c73b37e7b201dbb0a078e3583c022ceb7687)]:
  - @tsrx/solid@0.0.26
  - @tsrx/preact@0.0.21
  - @tsrx/react@0.1.20
  - @tsrx/ripple@0.0.28
  - @tsrx/vue@0.0.21

## 0.3.45

### Patch Changes

- Updated dependencies
  [[`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`3928ac8`](https://github.com/Ripple-TS/ripple/commit/3928ac8816399f9eccfd40081d480042a9d74030)]:
  - @tsrx/ripple@0.0.27
  - @tsrx/react@0.1.19
  - @tsrx/preact@0.0.20
  - @tsrx/solid@0.0.25
  - @tsrx/vue@0.0.20

## 0.3.44

### Patch Changes

- Updated dependencies
  [[`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f)]:
  - @tsrx/ripple@0.0.26
  - @tsrx/solid@0.0.24
  - @tsrx/vue@0.0.19
  - @tsrx/preact@0.0.19
  - @tsrx/react@0.1.18

## 0.3.43

### Patch Changes

- Updated dependencies
  [[`5c6ee71`](https://github.com/Ripple-TS/ripple/commit/5c6ee71bfd4f5dc443c43eb34e631bb032606faf),
  [`83b19fd`](https://github.com/Ripple-TS/ripple/commit/83b19fd67aa27eb10e93205dd88c61b13ffbc523)]:
  - @tsrx/ripple@0.0.25
  - @tsrx/preact@0.0.18
  - @tsrx/react@0.1.17
  - @tsrx/solid@0.0.23
  - @tsrx/vue@0.0.18

## 0.3.42

### Patch Changes

- Updated dependencies
  [[`b4cc83f`](https://github.com/Ripple-TS/ripple/commit/b4cc83f07d8777d5882d1e853493941a3f6224ae)]:
  - @tsrx/ripple@0.0.24
  - @tsrx/react@0.1.16
  - @tsrx/preact@0.0.17
  - @tsrx/solid@0.0.22
  - @tsrx/vue@0.0.17

## 0.3.41

### Patch Changes

- Updated dependencies
  [[`76fd362`](https://github.com/Ripple-TS/ripple/commit/76fd3622f3e6432787fadb1a96337541424b25aa)]:
  - @tsrx/preact@0.0.16
  - @tsrx/react@0.1.15
  - @tsrx/ripple@0.0.23
  - @tsrx/solid@0.0.21
  - @tsrx/vue@0.0.16

## 0.3.40

### Patch Changes

- Updated dependencies
  [[`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d)]:
  - @tsrx/ripple@0.0.22
  - @tsrx/react@0.1.14
  - @tsrx/preact@0.0.15
  - @tsrx/solid@0.0.20
  - @tsrx/vue@0.0.15

## 0.3.39

### Patch Changes

- Updated dependencies
  [[`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108)]:
  - @tsrx/react@0.1.13
  - @tsrx/preact@0.0.14
  - @tsrx/solid@0.0.19
  - @tsrx/vue@0.0.14
  - @tsrx/ripple@0.0.21

## 0.3.38

### Patch Changes

- Updated dependencies
  [[`088299c`](https://github.com/Ripple-TS/ripple/commit/088299ce94a6022c017ce2e56c7e1b59bd5973f7),
  [`bce43be`](https://github.com/Ripple-TS/ripple/commit/bce43be304812ca04dd8d196e2439f28ea392237)]:
  - @tsrx/react@0.1.12
  - @tsrx/preact@0.0.13
  - @tsrx/solid@0.0.18
  - @tsrx/ripple@0.0.20
  - @tsrx/vue@0.0.13

## 0.3.37

### Patch Changes

- Updated dependencies
  [[`c631ab0`](https://github.com/Ripple-TS/ripple/commit/c631ab0076b7e2cb30f4998101b54c3a86e78c61)]:
  - @tsrx/react@0.1.11
  - @tsrx/preact@0.0.12
  - @tsrx/solid@0.0.17
  - @tsrx/ripple@0.0.19
  - @tsrx/vue@0.0.12

## 0.3.36

### Patch Changes

- Updated dependencies
  [[`f660969`](https://github.com/Ripple-TS/ripple/commit/f66096972bc8d2f03061e6018d03e40207761aaa),
  [`f660969`](https://github.com/Ripple-TS/ripple/commit/f66096972bc8d2f03061e6018d03e40207761aaa)]:
  - @tsrx/vue@0.0.11
  - @tsrx/preact@0.0.11
  - @tsrx/react@0.1.10
  - @tsrx/ripple@0.0.18
  - @tsrx/solid@0.0.16

## 0.3.35

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.0.10
  - @tsrx/react@0.1.9
  - @tsrx/ripple@0.0.17
  - @tsrx/solid@0.0.15

## 0.3.34

### Patch Changes

- [#970](https://github.com/Ripple-TS/ripple/pull/970)
  [`383feed`](https://github.com/Ripple-TS/ripple/commit/383feed84b09541c0b58992c09816b5a15c2d2d8)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Add a `tsrx-tsc` bin that
  runs TypeScript with TSRX file support.

- [`8e2aa8e`](https://github.com/Ripple-TS/ripple/commit/8e2aa8e75678c9ebc9b72055f4da474c82a8e834)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add prepare script to the
  typescript-plugin to make sure dist is published and in general provided. Change
  the ones that point their main to dist to prepare from prepack to cover more use
  cases.
- Updated dependencies
  [[`fcd25aa`](https://github.com/Ripple-TS/ripple/commit/fcd25aa549db0d56ccbd596b657b856a5061e20f),
  [`30126c7`](https://github.com/Ripple-TS/ripple/commit/30126c753c3a08809bacd07c8cf2eca84e8f8cbb),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`fee8620`](https://github.com/Ripple-TS/ripple/commit/fee8620fa4e82a7c7e4adb3e434e9db552a3e157),
  [`2fcacb4`](https://github.com/Ripple-TS/ripple/commit/2fcacb471d7780074f92b20c9b394f7650a941bb)]:
  - @tsrx/react@0.1.8
  - @tsrx/preact@0.0.9
  - @tsrx/solid@0.0.14
  - @tsrx/ripple@0.0.16

## 0.3.33

### Patch Changes

- Updated dependencies
  [[`a9f706d`](https://github.com/Ripple-TS/ripple/commit/a9f706d6626dc1a9e8505d9ea8f16989b2b024b3),
  [`52ded23`](https://github.com/Ripple-TS/ripple/commit/52ded234b486acb3543b811be44864bd6596b4da)]:
  - @tsrx/react@0.1.7
  - @tsrx/solid@0.0.13
  - @tsrx/preact@0.0.8
  - @tsrx/ripple@0.0.15

## 0.3.32

### Patch Changes

- Updated dependencies []:
  - @tsrx/preact@0.0.7
  - @tsrx/react@0.1.6
  - @tsrx/ripple@0.0.14
  - @tsrx/solid@0.0.12

## 0.3.31

### Patch Changes

- [#941](https://github.com/Ripple-TS/ripple/pull/941)
  [`079617d`](https://github.com/Ripple-TS/ripple/commit/079617d639569e4cb2c79239011a6b892dbdbb45)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add Preact compiler
  resolution for `.tsrx` language service support.

- Updated dependencies
  [[`7529e1f`](https://github.com/Ripple-TS/ripple/commit/7529e1fe3f0870319bd3399501fd2eb43c516065)]:
  - @tsrx/react@0.1.5
  - @tsrx/preact@0.0.6
  - @tsrx/solid@0.0.11
  - @tsrx/ripple@0.0.13

## 0.3.30

### Patch Changes

- Updated dependencies
  [[`7f59ed8`](https://github.com/Ripple-TS/ripple/commit/7f59ed80d7b44c847fb9eb8bf00d4fe9835c3136)]:
  - @tsrx/ripple@0.0.12
  - @tsrx/react@0.1.4

## 0.3.29

### Patch Changes

- Updated dependencies
  [[`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a),
  [`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a)]:
  - @tsrx/react@0.1.3
  - @tsrx/ripple@0.0.11

## 0.3.28

### Patch Changes

- Updated dependencies
  [[`4292598`](https://github.com/Ripple-TS/ripple/commit/42925982e88f48f0af6cc74deeaa3c17bc6657cf),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8)]:
  - @tsrx/react@0.1.2
  - @tsrx/ripple@0.0.10

## 0.3.27

## 0.3.26

### Patch Changes

- [#916](https://github.com/Ripple-TS/ripple/pull/916)
  [`5b01246`](https://github.com/Ripple-TS/ripple/commit/5b01246b8e1a3a3c7c9da294f3ebda8c73af3ee7)
  Thanks [@trueadm](https://github.com/trueadm)! - Rename the TypeScript plugin
  package to `@tsrx/typescript-plugin` and update local consumers, templates, and
  playgrounds to use the new package name.

- [`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Correct package versions.

- Updated dependencies
  [[`5b01246`](https://github.com/Ripple-TS/ripple/commit/5b01246b8e1a3a3c7c9da294f3ebda8c73af3ee7),
  [`fab49f7`](https://github.com/Ripple-TS/ripple/commit/fab49f7da8ec13c981f1c7b3102703d0c349fc1e)]:
  - @tsrx/react@0.1.1
  - @tsrx/ripple@0.0.9

## 1.0.1

### Patch Changes

- Updated dependencies
  [[`316cba1`](https://github.com/Ripple-TS/ripple/commit/316cba18614e5ef59dce15e0de6e720eb922955f)]:
  - @tsrx/ripple@0.0.8

## 1.0.0

### Patch Changes

- Updated dependencies
  [[`f82f95f`](https://github.com/Ripple-TS/ripple/commit/f82f95fcf99aa58be086c69a37ed0e5b170e1a76),
  [`1856b0f`](https://github.com/Ripple-TS/ripple/commit/1856b0f2df681b501253ebb8d8314b84fceb822b)]:
  - @tsrx/react@0.1.0
  - @tsrx/ripple@0.0.7

## 0.3.25

### Patch Changes

- Updated dependencies
  [[`0babf74`](https://github.com/Ripple-TS/ripple/commit/0babf745f0bdfe04a70d8f19730097007c4f1705)]:
  - @tsrx/react@0.0.7

## 0.3.24

### Patch Changes

- Updated dependencies
  [[`01b4ed6`](https://github.com/Ripple-TS/ripple/commit/01b4ed663f1deb9306ad401d02dbec0f5d27cdc5)]:
  - @tsrx/react@0.0.6

## 0.3.23

### Patch Changes

- Updated dependencies
  [[`73ceaac`](https://github.com/Ripple-TS/ripple/commit/73ceaacd029fb634a62252abdda59ab5f2bec15d)]:
  - @tsrx/ripple@0.0.6
  - @tsrx/react@0.0.5

## 0.3.22

## 0.3.21

### Patch Changes

- Updated dependencies
  [[`34d64e5`](https://github.com/Ripple-TS/ripple/commit/34d64e5028aee91a22a1cd1d8490c1c64105a7cd),
  [`34d64e5`](https://github.com/Ripple-TS/ripple/commit/34d64e5028aee91a22a1cd1d8490c1c64105a7cd)]:
  - @tsrx/react@0.0.4

## 0.3.20

### Patch Changes

- Updated dependencies
  [[`1e34bbd`](https://github.com/Ripple-TS/ripple/commit/1e34bbd762bc931c34e562bf100aeb103aa45368)]:
  - @tsrx/react@0.0.3

## 0.3.19

### Patch Changes

- [#877](https://github.com/Ripple-TS/ripple/pull/877)
  [`7610ef8`](https://github.com/Ripple-TS/ripple/commit/7610ef84847bb77cc83488a902ecb6f96594e113)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Convert the Ripple language
  server, TypeScript plugin, and VS Code extension codebases from CommonJS source
  files to ESM source files, while publishing built dist entrypoints instead of
  source files.

  This updates package metadata such as `type: module` and dist-based `main`
  paths, replaces `require` and `module.exports` usage with `import` and `export`,
  and adds tsdown bundling configs that emit CommonJS dist output plus a
  dist/package.json that forces `type: commonjs`.

  Development builds also include sourcemaps.

## 0.3.18

### Patch Changes

- Updated dependencies
  [[`4cb69cc`](https://github.com/Ripple-TS/ripple/commit/4cb69cc780d48c26493e3144006caf4b11df8e1d)]:
  - @tsrx/react@0.0.2

## 0.3.17

### Patch Changes

- Updated dependencies []:
  - @tsrx/ripple@0.0.5

## 0.3.16

### Patch Changes

- Updated dependencies []:
  - @tsrx/ripple@0.0.4

## 0.3.15

### Patch Changes

- Updated dependencies
  [[`a14097a`](https://github.com/Ripple-TS/ripple/commit/a14097a688ad85c236a6619cef527c78787ab367)]:
  - @tsrx/ripple@0.0.3

## 0.3.14

### Patch Changes

- Updated dependencies
  [[`228f1bb`](https://github.com/Ripple-TS/ripple/commit/228f1bb36cd3e8506c422ed0997164bf5a0b5fe2)]:
  - @tsrx/ripple@0.0.2

## 0.3.13

### Patch Changes

- [`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `.rsrx` support across
  Ripple tooling and rename the repository's tracked `.ripple` modules to `.rsrx`.
- Updated dependencies
  [[`4eb4d68`](https://github.com/Ripple-TS/ripple/commit/4eb4d6851573d771d65f1e85b1b442ad3cdc53d2),
  [`48af856`](https://github.com/Ripple-TS/ripple/commit/48af85678d5e1b32bb1c5e3fbb2fb07498bc88a3),
  [`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)]:
  - ripple@0.3.13

## 0.3.12

### Patch Changes

- [#859](https://github.com/Ripple-TS/ripple/pull/859)
  [`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)
  Thanks [@trueadm](https://github.com/trueadm)! - Add first-phase `.tsrx` support
  across the core Ripple tooling so Vite, Rollup, TypeScript, the language server,
  Prettier, ESLint, and editor integrations accept both `.ripple` and `.tsrx`
  files.

- Updated dependencies []:
  - ripple@0.3.12

## 0.3.11

### Patch Changes

- Updated dependencies
  [[`6792c70`](https://github.com/Ripple-TS/ripple/commit/6792c700db30ec0c25077bf8892753f18eddc5cc),
  [`f2624a6`](https://github.com/Ripple-TS/ripple/commit/f2624a6596479480c47317ea3030863214a6e2b3),
  [`13323dd`](https://github.com/Ripple-TS/ripple/commit/13323dddbcb68e1e8e373142884a7c54fbb76cd7)]:
  - ripple@0.3.11

## 0.3.10

### Patch Changes

- Updated dependencies
  [[`aef1253`](https://github.com/Ripple-TS/ripple/commit/aef1253dd79c067a8358172d502dc21d8a9a9085)]:
  - ripple@0.3.10

## 0.3.9

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.9

## 0.3.8

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.8

## 0.3.7

### Patch Changes

- Updated dependencies
  [[`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117)]:
  - ripple@0.3.7

## 0.3.6

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies
  [[`218a72c`](https://github.com/Ripple-TS/ripple/commit/218a72c3e663910636eec1d065c58afe30813c84)]:
  - ripple@0.3.5

## 0.3.4

### Patch Changes

- Updated dependencies
  [[`92982cd`](https://github.com/Ripple-TS/ripple/commit/92982cd7b918d0afee9334c74765573b30c8a645),
  [`747ae1f`](https://github.com/Ripple-TS/ripple/commit/747ae1fc7948e994eeb521f3ed78711c9dd3e802),
  [`abe1caa`](https://github.com/Ripple-TS/ripple/commit/abe1caa6ab636722099a6ecd4cafbf117d208ec2),
  [`046d0ba`](https://github.com/Ripple-TS/ripple/commit/046d0baf190d161c3b851799080d11eb4f95e094),
  [`79a920e`](https://github.com/Ripple-TS/ripple/commit/79a920e30f0f35f2ec07ff8d52dc709f8bb74c77),
  [`83807a4`](https://github.com/Ripple-TS/ripple/commit/83807a412603ff49c398f9365b011fd4b4a5f8bf)]:
  - ripple@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies
  [[`cd1073f`](https://github.com/Ripple-TS/ripple/commit/cd1073f7cc8085c8b200ada4faf77b2c35b10c6c)]:
  - ripple@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies
  [[`42524c9`](https://github.com/Ripple-TS/ripple/commit/42524c9551b1950d7f7a0336ce396fc312b6fe51)]:
  - ripple@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies
  [[`87c2078`](https://github.com/Ripple-TS/ripple/commit/87c20780f6f6f7339cf94b9a9d08e028533df0a2)]:
  - ripple@0.3.1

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
  [[`61271cb`](https://github.com/Ripple-TS/ripple/commit/61271cb1c4777f2ab9093c6c89a5ad771ec98b7d),
  [`21dd402`](https://github.com/Ripple-TS/ripple/commit/21dd4029d7e027a0706cb133b09530a722feb73d),
  [`c2dbefe`](https://github.com/Ripple-TS/ripple/commit/c2dbefe5645c0c4f6e0ff4dc00d9c4de81616667),
  [`74a10cc`](https://github.com/Ripple-TS/ripple/commit/74a10cc5701962cd7c72b144d59b35ecb76263a3)]:
  - ripple@0.3.0

## 0.2.216

### Patch Changes

- [#764](https://github.com/Ripple-TS/ripple/pull/764)
  [`95ea864`](https://github.com/Ripple-TS/ripple/commit/95ea8645b2cb27e2610a4ace4c8fb238c92d441a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fixes syntax color
  highlighting for `pending`

- Updated dependencies
  [[`9fb507d`](https://github.com/Ripple-TS/ripple/commit/9fb507d76af6fd6a5c636af1976d1e03d3e869ac),
  [`e1de4bb`](https://github.com/Ripple-TS/ripple/commit/e1de4bb9df75342a693cda24d0999a423db05ec4),
  [`95ea864`](https://github.com/Ripple-TS/ripple/commit/95ea8645b2cb27e2610a4ace4c8fb238c92d441a)]:
  - ripple@0.2.216

## 0.2.215

### Patch Changes

- Updated dependencies
  [[`a9ecda4`](https://github.com/Ripple-TS/ripple/commit/a9ecda4e3f29e3b934d9f5ee80d55c059ba36ebe),
  [`6653c5c`](https://github.com/Ripple-TS/ripple/commit/6653c5cebfbd4dce129906a25686ef9c63dc592a),
  [`307dcf3`](https://github.com/Ripple-TS/ripple/commit/307dcf30f27dae987a19a59508cc2593c839eda3)]:
  - ripple@0.2.215

## 0.2.214

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.214

## 0.2.213

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.213

## 0.2.212

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.212

## 0.2.211

### Patch Changes

- Updated dependencies
  [[`fa285f4`](https://github.com/Ripple-TS/ripple/commit/fa285f441ab8d748c3dfea6adb463e3ca6d614b5)]:
  - ripple@0.2.211

## 0.2.210

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.210

## 0.2.209

### Patch Changes

- Updated dependencies
  [[`96a5614`](https://github.com/Ripple-TS/ripple/commit/96a56141de8aa667a64bf53ad06f63292e38b1d9),
  [`ae3aa98`](https://github.com/Ripple-TS/ripple/commit/ae3aa981515f81e62a699497e624dd0c2e3d2c91)]:
  - ripple@0.2.209
