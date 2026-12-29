# @tsrx/prettier-plugin

## 0.7.34

No changes in this release.

## 0.7.33

### Patch Changes

- Updated dependencies
  [[`cbdc1df`](https://github.com/tsrx-org/tsrx/commit/cbdc1dfa1479b804fa59990aa510be5464dd33fb),
  [`870a4ec`](https://github.com/tsrx-org/tsrx/commit/870a4ecbb34b24ed41a0e159108d20787a443082)]:
  - @tsrx/core@0.14.0

## 0.7.32

### Patch Changes

- Updated dependencies
  [[`2b4a90d`](https://github.com/tsrx-org/tsrx/commit/2b4a90dee1263eb581eb3a283be7c935a00a2ea6),
  [`3833c34`](https://github.com/tsrx-org/tsrx/commit/3833c34a15a44d064a0581f62e16d01525bbecd6),
  [`5629d36`](https://github.com/tsrx-org/tsrx/commit/5629d36d3840a6e8c1a3bc09e30f73f834cbbce2)]:
  - @tsrx/core@0.13.7

## 0.7.31

### Patch Changes

- Updated dependencies
  [[`3b0e6fe`](https://github.com/tsrx-org/tsrx/commit/3b0e6fe0a5d6924d454268e937766a6486c188e3)]:
  - @tsrx/core@0.13.6

## 0.7.30

### Patch Changes

- [#1650](https://github.com/tsrx-org/tsrx/pull/1650)
  [`38f3130`](https://github.com/tsrx-org/tsrx/commit/38f31308dff3258c16d1ca333b43f22b88cac47b)
  Thanks [@trueadm](https://github.com/trueadm)! - Parse and format `component`
  declarations, and the render types `renders`, `renders?` and `renders*`, in
  `.tsrx` files ([#1648](https://github.com/tsrx-org/tsrx/issues/1648)).
- Updated dependencies
  [[`5ac92e4`](https://github.com/tsrx-org/tsrx/commit/5ac92e4e85fb91fdc24263069e6fcc3fe10febb3),
  [`38f3130`](https://github.com/tsrx-org/tsrx/commit/38f31308dff3258c16d1ca333b43f22b88cac47b),
  [`2424ae6`](https://github.com/tsrx-org/tsrx/commit/2424ae69b22f827f57eb89c7b129a431ed702167),
  [`7f35b46`](https://github.com/tsrx-org/tsrx/commit/7f35b46c347ed552b14c56691167b6b8ff094a06)]:
  - @tsrx/core@0.13.5

## 0.7.29

### Patch Changes

- Updated dependencies
  [[`6b90a22`](https://github.com/tsrx-org/tsrx/commit/6b90a22271246d326be9b2d849e63404b5feedb4),
  [`400d1bb`](https://github.com/tsrx-org/tsrx/commit/400d1bbc1dab2684b38c92dc5eb138866a6230d3)]:
  - @tsrx/core@0.13.4

## 0.7.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.13.3

## 0.7.27

### Patch Changes

- Updated dependencies
  [[`51bc3ce`](https://github.com/tsrx-org/tsrx/commit/51bc3ce324af43b5255de4ff6c3d82bc8a090096),
  [`058bf9d`](https://github.com/tsrx-org/tsrx/commit/058bf9dc6c5913365a6d0a603fc71a0eaf7ad386),
  [`096b87b`](https://github.com/tsrx-org/tsrx/commit/096b87b75c0e21dc337d0a67e8858d0866c5c69e),
  [`e94905a`](https://github.com/tsrx-org/tsrx/commit/e94905ae395c2c535b2700a50d9bab61d1adf07a),
  [`44e8461`](https://github.com/tsrx-org/tsrx/commit/44e84615324c1461f1d2b3c6b07a962770ed5e65)]:
  - @tsrx/core@0.13.2

## 0.7.26

No changes in this release.

## 0.7.25

No changes in this release.

## 0.7.24

### Patch Changes

- Updated dependencies
  [[`fa6e496`](https://github.com/tsrx-org/tsrx/commit/fa6e496dab93ede54c58c8bd603122dabb69527d)]:
  - @tsrx/core@0.13.1

## 0.7.23

No changes in this release.

## 0.7.22

No changes in this release.

## 0.7.21

No changes in this release.

## 0.7.20

No changes in this release.

## 0.7.19

### Patch Changes

- [#1552](https://github.com/tsrx-org/tsrx/pull/1552)
  [`eed7dca`](https://github.com/tsrx-org/tsrx/commit/eed7dcaa9a43268b655c775583e4f78714b367c6)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Read the comments after
  an `abstract` in a block once each. Whether a class `static` block follows the
  modifiers was read with a pattern that took time exponential in the number of
  comments after `abstract` when none follows: `function f() { abstract` and 28
  comments before `interface I {} }` took seconds to report its error, 30 half a
  minute. The pattern also read the code between two comments as one comment, and
  the text of a line comment as code, so an `abstract` in a block was formatted
  with its modifiers left out when a comment before a class `static` block came
  anywhere after it (`abstract /* a */ interface I {}`), or a line comment after
  it held `static {` (`abstract static // static {`), where Prettier's
  `typescript` parser reports it. Both now report the error at once. A `static`
  among the modifiers before a class `static` block (`abstract static static {}`)
  is now one of them, as Prettier's `typescript` parser reads it, and formats as
  the block, where the formatter reported TS1184.
- Updated dependencies
  [[`7637f8f`](https://github.com/tsrx-org/tsrx/commit/7637f8fe94e658c6f3e500ab37c7a766227ef953),
  [`2c766d9`](https://github.com/tsrx-org/tsrx/commit/2c766d9f00046c970e8e12fd88b75c600b0ca72b),
  [`4f9378f`](https://github.com/tsrx-org/tsrx/commit/4f9378f19a3a93d7f6a8a2255aa05b6c8a9234b7),
  [`c998033`](https://github.com/tsrx-org/tsrx/commit/c9980338c9aba587a1f3491e53f26c4d2b07e342)]:
  - @tsrx/core@0.13.0

## 0.7.18

No changes in this release.

## 0.7.17

### Patch Changes

- [#1525](https://github.com/tsrx-org/tsrx/pull/1525)
  [`3331fc2`](https://github.com/tsrx-org/tsrx/commit/3331fc278e5e606a82cefdb956809a742cc23f74)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `-` in a JSX member
  name's part after a `.` (`<X.A-b />`), which a compile reports as TS1003
  `Identifier expected.` at the `-` (TS1005 `'>' expected.` in a closing tag), is
  now rejected by the Prettier plugin, as Prettier's `typescript` parser rejects
  it, where the plugin formatted it, and reported by the ESLint parser as a parse
  error, as it does an escape in a JSX name, where it linted the code. The error
  now comes before a scanner error at the next token, as in TypeScript:
  `<X.A-b # />`, `<X.A-b " />` and an invalid escape after the `-` report TS1003,
  where they reported the scanner's TS1127, TS1002 or TS1125. A collecting or
  loose compile reads on in two more places, so the editor keeps the file: past
  the `=` of a `-=` (`<X.A-=b />`), and where a closing tag differs from its
  opening tag only after a `-` in a member's part (`<X.A></X.A-b>`,
  `<X.A-b></X.A>`), which TypeScript reads as the same name, where they threw
  TS1012 or TSRX1003.

- [#1526](https://github.com/tsrx-org/tsrx/pull/1526)
  [`9f1b43d`](https://github.com/tsrx-org/tsrx/commit/9f1b43d66c2d37e5f8ec2633c9ed22e1835943c8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A token that starts no
  statement where a statement in a list starts (`export` before no declaration, as
  in `export foo;` or `export declare @dec class A {}`, or a class member
  modifier, as in `accessor x;`) no longer makes the editor lose the file. A
  collecting or loose compile records TS1128 `Declaration or statement expected.`
  over the token and reads on from the next token, as TypeScript's parser does, so
  the rest of the file keeps its mappings; a strict compile still throws it. Where
  the rest of the file fails to parse, the compile still throws TS1128 at the
  token, as before. In a `case` clause the error is now TS1129
  `Statement expected.`, as in TypeScript. The Prettier plugin rejects both codes,
  as Prettier's `typescript` parser does, and the ESLint parser reports them as
  parse errors, since the tree leaves the token out.

  A syntax error that a collecting compile records and reads on after, as these
  and an escape in a JSX name (`<Inn\u0065r />`, TS17021), now comes before the
  checker errors held around it, as in TypeScript
  (`{ namespace N { export foo; } }` records TS1128 before the namespace's
  TS1235), and is no longer dropped with them when the code around it fails later:
  `async <T,>(x = <A\u0062 />) => ;` now throws TS17021, which TypeScript reports
  first, where it threw TS1012 at the `;`.

- [#1527](https://github.com/tsrx-org/tsrx/pull/1527)
  [`142d459`](https://github.com/tsrx-org/tsrx/commit/142d459bf7805b8c7df049442f9ef5ccadd87d5a)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `using` or
  `await using` declaration's name without an initializer is now TypeScript's
  TS1155 `'using' declarations must be initialized.` on the name, as for a `const`
  one: a strict compile throws it, and a collecting or loose compile records it
  and reads on, so the editor keeps the file. It was acorn's error at the token
  after the name, thrown in every mode (`using x;`, `await using x;`,
  `for (using of;;) {}`). After `declare`, which makes the declaration ambient to
  TypeScript, there is none: `declare using x;` is TS1491 on `declare` alone, as
  in TypeScript. A missing initializer inside a `using` declaration's binding
  pattern now comes after the pattern's TS1492, and after a modifier's error
  before it (`abstract using {x} = y, z;`), as TypeScript reports them. TS1155 on
  a name written with an escape (`const \u0078;`) now covers the whole name. The
  Prettier plugin rejects a `using` declaration without an initializer, as
  Prettier's `typescript` parser does, where it formats a `const` one, and
  `declare` before a `using` or `await using` declaration in a block (TS1184),
  which it printed without the `declare` (`{ declare using x = y; }` became
  `{ using x = y; }`).
- Updated dependencies
  [[`b28a7b2`](https://github.com/tsrx-org/tsrx/commit/b28a7b204daab0607316394e5358b07dea5d91a8),
  [`890f4d8`](https://github.com/tsrx-org/tsrx/commit/890f4d82d6f2a36e0283d1986d12ff1c4748666d),
  [`b1d2761`](https://github.com/tsrx-org/tsrx/commit/b1d27612d59da3ab14ddd5898de7f6baa99ebaba),
  [`3eb6403`](https://github.com/tsrx-org/tsrx/commit/3eb640322526da59621d0d01fb3a415e322baf55),
  [`0a6939e`](https://github.com/tsrx-org/tsrx/commit/0a6939eab8f51695a77ff45f600dff54ed0d6fe1),
  [`4fd52c8`](https://github.com/tsrx-org/tsrx/commit/4fd52c8982d0ea85dbe53d3ead093e6f5dc3eb0a),
  [`5958301`](https://github.com/tsrx-org/tsrx/commit/5958301f33dc9968f5ffca972a1abdcab266a91b),
  [`0cbd22d`](https://github.com/tsrx-org/tsrx/commit/0cbd22d1e6fc17c77e3a85dd4afc3c23ce24b7ab),
  [`d8afb8e`](https://github.com/tsrx-org/tsrx/commit/d8afb8e37274cbecd95913141cf169f1a0bef563),
  [`24e698f`](https://github.com/tsrx-org/tsrx/commit/24e698f5cbb7b4706def61742ea9a1bdeb440a0a),
  [`83fd00e`](https://github.com/tsrx-org/tsrx/commit/83fd00ea9ee5dff7915d9912538fb86f36f52936),
  [`3331fc2`](https://github.com/tsrx-org/tsrx/commit/3331fc278e5e606a82cefdb956809a742cc23f74),
  [`b6905e4`](https://github.com/tsrx-org/tsrx/commit/b6905e474b9a0e158e96ec4b623e1f23aa7a8d87),
  [`9f1b43d`](https://github.com/tsrx-org/tsrx/commit/9f1b43d66c2d37e5f8ec2633c9ed22e1835943c8),
  [`ce368a8`](https://github.com/tsrx-org/tsrx/commit/ce368a82627a263eb49c0168a4e4b3a93c65fe82),
  [`142d459`](https://github.com/tsrx-org/tsrx/commit/142d459bf7805b8c7df049442f9ef5ccadd87d5a)]:
  - @tsrx/core@0.12.0

## 0.7.16

### Patch Changes

- [#1505](https://github.com/tsrx-org/tsrx/pull/1505)
  [`81e9fa8`](https://github.com/tsrx-org/tsrx/commit/81e9fa827c4525715dceda61d6630561110524c8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `using` or
  `await using` declaration is read where TypeScript reads one. `await` with
  `using x = y;` on the next line is an `await using` declaration, which compiles
  to `await using x = y;`, where it failed with TS1005 `';' expected.`, and in the
  editor `await` and `using` each map to their place in it. A binding pattern in
  one (`using {x} = y;`, `await using {x} = y;`, a later declarator such as
  `using a = b, [x] = y;`, or a `for` head) is TypeScript's TS1492
  `'using' declarations may not have binding patterns.` at the pattern, which a
  strict compile throws and the editor shows, where it failed with TS1434, TS1012
  or TS1005. With `declare`, `declare using {x} = y;` and `declare await` with
  `using x = y;` on the next line now get TypeScript's TS1491 and TS1495 for the
  `declare`, where they failed with `';' expected.`. A `using` declaration before
  `in` (`for (using x in y)`) is TS1493 or TS1494 on the declaration, as in
  TypeScript, which the editor now shows with the file's other errors, where it
  was reported at `in` and stopped the editor's compile. The Prettier plugin
  refuses to format a binding pattern in a `using` declaration, as Prettier's
  `typescript` parser does.
- Updated dependencies
  [[`ae94a31`](https://github.com/tsrx-org/tsrx/commit/ae94a31f4e3088b0eec46fd31e2c7a44da6e8813),
  [`8755f2c`](https://github.com/tsrx-org/tsrx/commit/8755f2c531b09c163681df6c42d38176ca443df0),
  [`20e7155`](https://github.com/tsrx-org/tsrx/commit/20e7155b3b28ad01d313150fbc851a290c4e752c),
  [`c7beeec`](https://github.com/tsrx-org/tsrx/commit/c7beeec9538fd49a81ffba077f9d6c7e440fc829),
  [`e79b5ac`](https://github.com/tsrx-org/tsrx/commit/e79b5aca06cbd1bc85268d3b2d83fd35314a2a9f),
  [`9ea9088`](https://github.com/tsrx-org/tsrx/commit/9ea9088ccd951182bf76c1ebccdaefb3ed5f5830),
  [`fac56bc`](https://github.com/tsrx-org/tsrx/commit/fac56bc2c5cdcb45b198f94a50a58808113a90e1),
  [`78557b4`](https://github.com/tsrx-org/tsrx/commit/78557b4544f4d146db4f8e1b79db3ae70f07a20e),
  [`9e738d5`](https://github.com/tsrx-org/tsrx/commit/9e738d5c26cfb250f4973d2a514a1d567a77723d),
  [`1bf9f5b`](https://github.com/tsrx-org/tsrx/commit/1bf9f5b5146a02d632075a7bd341aa620ac95a82),
  [`d1751c1`](https://github.com/tsrx-org/tsrx/commit/d1751c134c9d2f6b1e3aa163c83935158e600d88),
  [`1873071`](https://github.com/tsrx-org/tsrx/commit/1873071db778c2dd7dbcb93f3dbe9a9e591eba35),
  [`b721193`](https://github.com/tsrx-org/tsrx/commit/b7211934e8774fa49a0d969a08a261bbf1d71d0b),
  [`a572240`](https://github.com/tsrx-org/tsrx/commit/a5722401743376f37fb851ce15c3c9f0065570ab),
  [`81e9fa8`](https://github.com/tsrx-org/tsrx/commit/81e9fa827c4525715dceda61d6630561110524c8),
  [`252593b`](https://github.com/tsrx-org/tsrx/commit/252593b7a3596634a2c05bac63ef37bd52b0c9d3)]:
  - @tsrx/core@0.11.0

## 0.7.15

### Patch Changes

- Updated dependencies
  [[`e679ea7`](https://github.com/tsrx-org/tsrx/commit/e679ea723e75673a6b4c8224687ea3524344d31b)]:
  - @tsrx/core@0.10.0

## 0.7.14

### Patch Changes

- [#1493](https://github.com/tsrx-org/tsrx/pull/1493)
  [`e75d581`](https://github.com/tsrx-org/tsrx/commit/e75d581a055287586532f674edc110d7041f3d6c)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A JSX name written with
  a Unicode escape is now reported as TS17021, "Unicode escape sequence cannot
  appear here.", as TypeScript reports it in a `.tsx` file: on the tag name
  (`<Inn\u0065r />`, `</Inn\u0065r>`), on the part of a member or namespaced name
  that has the escape (`<ns.Inn\u0065r />`, `x:t\u0069tle`), and on an attribute
  name (`data-\u0061`, `\u0074itle`). A build throws it. The editor and other
  collecting compiles report it, once per name, and still read the name as the one
  the escapes spell, so its hover, definition, rename, diagnostics and closing tag
  keep working. Under TypeScript 7 the error hides TypeScript's own errors on the
  name only, not in the rest of the element. Prettier's `typescript` parser
  rejects such a name too, and so does the formatter now, rather than rewriting
  it, and ESLint reports it as a parse error at the escape.

  In 0.8.1 a name with an escape after its first character compiled to broken
  output (`<Inn\u0065r n={3} />` to `<Inn er n={3} />`, `data-\u0061="1"` to two
  attributes) or didn't parse, but a name that starts with one compiled and worked
  (`<b \u0074itle="t" />` gave `title="t"`), and now fails to compile.

  Migration: write the name without the escape: `\u0074itle` becomes `title`, and
  `Inn\u0065r` becomes `Inner`.

- Updated dependencies
  [[`835320d`](https://github.com/tsrx-org/tsrx/commit/835320d4a7660a7e382a166cb2a8c1188e064c98),
  [`e75d581`](https://github.com/tsrx-org/tsrx/commit/e75d581a055287586532f674edc110d7041f3d6c),
  [`b718942`](https://github.com/tsrx-org/tsrx/commit/b718942eb90fae98dcfcf6348dca5145bd354582),
  [`e65e512`](https://github.com/tsrx-org/tsrx/commit/e65e5125ae4c3fc46efd787ad6521a90283a484a),
  [`822c103`](https://github.com/tsrx-org/tsrx/commit/822c103329a33d8c5d6631baabe809a662725919),
  [`d4d97a3`](https://github.com/tsrx-org/tsrx/commit/d4d97a3caf776d9139b9da90c6c10f78db12c848),
  [`7c86de0`](https://github.com/tsrx-org/tsrx/commit/7c86de009883d959b0a006e6faf45d8ba15d93df)]:
  - @tsrx/core@0.9.0

## 0.7.13

### Patch Changes

- Updated dependencies
  [[`11b76f8`](https://github.com/tsrx-org/tsrx/commit/11b76f8c7ce70c34b4ddebdb292a06e5131285c1),
  [`395d412`](https://github.com/tsrx-org/tsrx/commit/395d4126ac165cc76d2b3ce5ae41fa999529771d),
  [`053a31d`](https://github.com/tsrx-org/tsrx/commit/053a31d15640e1f416602a5391a39d64a826c523),
  [`1962357`](https://github.com/tsrx-org/tsrx/commit/196235773fa62b13fa77464a0aecbd80653e219f),
  [`af26c98`](https://github.com/tsrx-org/tsrx/commit/af26c98f3e564769383b6f7a96a60b95df0a7b53),
  [`ccdd08b`](https://github.com/tsrx-org/tsrx/commit/ccdd08bc4dd31e0e18f8d6a1c58c53cbe84bacf9),
  [`f843a73`](https://github.com/tsrx-org/tsrx/commit/f843a735410df0fcb99bcae39d92afb33a0b596c)]:
  - @tsrx/core@0.8.1

## 0.7.12

### Patch Changes

- [#1468](https://github.com/tsrx-org/tsrx/pull/1468)
  [`97fcab0`](https://github.com/tsrx-org/tsrx/commit/97fcab08bcd9da332808c2fd8bcdc6f9d36c328b)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Never print `{" "}`
  right after an `@` in text. Where Prettier breaks a line at a space after a word
  that ends in `@` (`… contact us@ <a>…`, or `handle@ ` at the end of a text), it
  printed `us@{" "}`, which TSRX reads as an `@{ … }` code block: the text lost
  its `@` and the space, and formatting again turned it into `@{ (" "); }`. The
  `{" "}` now starts the next line (`us@` and then `{" "}<a>…`), which keeps the
  text and the space. Likewise a line break between an `@` and a `{` (`@⏎{value}`)
  stays, where Prettier joined them into `@{value}`.

- [#1461](https://github.com/tsrx-org/tsrx/pull/1461)
  [`a8a9594`](https://github.com/tsrx-org/tsrx/commit/a8a9594ec7b5a0b171eb076543c0c550c740cc9f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Keep an element's only
  text one child when a comment sits before or after it. The compiler leaves out a
  comment-only `{/* … */}` (or a TSRX `/* … */`) at either end of an element's
  children, so `<textarea>{/* note */} Some text </textarea>` still gives the
  `<textarea>` one string. The formatter laid such an element out as Prettier does
  once it broke, with the edge spaces as `{" "}` children, which gave it three
  children again. The comments now stay beside the text, and the text keeps its
  edge spaces as an element's only text does. A comment the compiler keeps (a
  `@ts-expect-error` or a JSDoc comment), a TSRX `// …` comment, which ends its
  line, and a text beside a comment whose words can't go on separate lines (one
  with a non-breaking space, U+200B or a reference to whitespace) print as before.
  `@tsrx/core` exports `renderChildren`, the children a compiler renders for a
  template node, which the formatter uses to decide, and it now takes linear time
  in a long run of comment-only `{}` children, where it took quadratic time.

- [#1439](https://github.com/tsrx-org/tsrx/pull/1439)
  [`1da8a6c`](https://github.com/tsrx-org/tsrx/commit/1da8a6cf3c2e86d5f5d175909726ba1a1a86f385)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Keep an element's only
  text one child when the element breaks. The compiler prints an element's only
  text with a space or tab at an edge as one literal (`{' a '}`), so a
  `<textarea>`, a `<title>` or a component that takes `children: string` gets one
  string. The formatter, as Prettier does, moved such a space into a `{" "}` child
  once the element didn't fit on a line or had several attributes, which gave the
  element two or three children again: React's `<textarea>` threw, `<title>`
  rendered empty, and a `children: string` component got an array. The space now
  stays beside its tag (`<textarea> Lorem ipsum …` and `… tempor </textarea>`),
  with the words filling the lines between, and a short text with several
  attributes stays on one line. A text the compiler would split over lines (one
  with a non-breaking space, U+200B or a reference to whitespace) stays on one
  line. A fragment's only text, text beside other children and a text the compiler
  splits anyway print as before. On Vue, which keeps a text's line breaks, a text
  that now fills from beside its opening tag can render a line break and
  indentation where Prettier's layout kept it on one line (in a `<textarea>` or
  `<pre>`, or with `white-space: pre`).
- Updated dependencies
  [[`b9e55da`](https://github.com/tsrx-org/tsrx/commit/b9e55da4b35b99b981e085bb231628ce2bc657c3),
  [`2965749`](https://github.com/tsrx-org/tsrx/commit/29657498701b5c93bd7f92f03203421b7e0ad06e),
  [`c2051bd`](https://github.com/tsrx-org/tsrx/commit/c2051bd0e3409ea1c952e049c9aaf789a979dcb5),
  [`3ed006b`](https://github.com/tsrx-org/tsrx/commit/3ed006bf3bba08b893f749f7a17218c688071e98),
  [`bc5e182`](https://github.com/tsrx-org/tsrx/commit/bc5e1825001afa784668cd7091b06eaab32384b3),
  [`86b8fe7`](https://github.com/tsrx-org/tsrx/commit/86b8fe7c8694496a8e64eaee1097247f6a4e204f),
  [`f02bc13`](https://github.com/tsrx-org/tsrx/commit/f02bc134ec12097349548a8c202edf7c1458ee0f),
  [`5e703a2`](https://github.com/tsrx-org/tsrx/commit/5e703a20767752361fabc7c8289e1e70eda120fc),
  [`65f20ad`](https://github.com/tsrx-org/tsrx/commit/65f20ad82c42326878d284eb9f911a719de444ef),
  [`9a4858c`](https://github.com/tsrx-org/tsrx/commit/9a4858ceb495407888d5b2ab16976f3b4c3e9e07),
  [`1f443c2`](https://github.com/tsrx-org/tsrx/commit/1f443c20e584e08f96f1768a0d8c14fe2e384aa8),
  [`235b523`](https://github.com/tsrx-org/tsrx/commit/235b523881dbad29fb600471443863394ab48159),
  [`1d3775c`](https://github.com/tsrx-org/tsrx/commit/1d3775c51c564488947c63658d1556e8e8cc9fc2),
  [`2541160`](https://github.com/tsrx-org/tsrx/commit/254116003f3a86d4d96cbbff2e662e3be1f80bc4),
  [`c121dcf`](https://github.com/tsrx-org/tsrx/commit/c121dcfc055462ffdc0bd3647c1961b9dc7fc6ca),
  [`8472671`](https://github.com/tsrx-org/tsrx/commit/847267193be0ed678ba7bef840c7207c6044b652),
  [`6f2eaea`](https://github.com/tsrx-org/tsrx/commit/6f2eaea34119c9ccaf5af22608d8f66930e03c04),
  [`bc099a7`](https://github.com/tsrx-org/tsrx/commit/bc099a772a31729395ba5d2b052e57015d1eb6ed),
  [`a15572e`](https://github.com/tsrx-org/tsrx/commit/a15572ea8e40497c1019d02e5e1a076bb994eb30),
  [`97384af`](https://github.com/tsrx-org/tsrx/commit/97384af9250bec5cb987bf36bac9e70852525821),
  [`a1c5c04`](https://github.com/tsrx-org/tsrx/commit/a1c5c047b9b7dfebfe0dd0b3ab78cbc307932db5),
  [`a8a9594`](https://github.com/tsrx-org/tsrx/commit/a8a9594ec7b5a0b171eb076543c0c550c740cc9f),
  [`f282066`](https://github.com/tsrx-org/tsrx/commit/f2820665ceee6ee99ec454e788e50590e2ec4fac),
  [`b6a8d06`](https://github.com/tsrx-org/tsrx/commit/b6a8d060582e4b8ff952beec13b13e9229108cb2),
  [`14720c8`](https://github.com/tsrx-org/tsrx/commit/14720c84ff9e737dddeebb2ae0dbfeb19e22129d),
  [`4415b25`](https://github.com/tsrx-org/tsrx/commit/4415b2513a9d7067aca211cf90c97ceb0403a483),
  [`dcaf9b1`](https://github.com/tsrx-org/tsrx/commit/dcaf9b1fe7352933b59dde7c1b3f97f482df48e1)]:
  - @tsrx/core@0.8.0

## 0.7.11

### Patch Changes

- Updated dependencies
  [[`383edb2`](https://github.com/tsrx-org/tsrx/commit/383edb2c425132dcdfd2fb21f12f452ecc9ea031),
  [`2ad6122`](https://github.com/tsrx-org/tsrx/commit/2ad61220197b4bcb1d8fc5edfff22f004991b985)]:
  - @tsrx/core@0.7.1

## 0.7.10

### Patch Changes

- Updated dependencies
  [[`4d4c40e`](https://github.com/tsrx-org/tsrx/commit/4d4c40e54fbe83c47001234aad7679ef18f7fed7)]:
  - @tsrx/core@0.7.0

## 0.7.9

### Patch Changes

- [#1419](https://github.com/tsrx-org/tsrx/pull/1419)
  [`4137330`](https://github.com/tsrx-org/tsrx/commit/413733092ce7291b792c656ac30a7958ff3643d9)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Show a class member's
  modifier errors in the editor and in `tsrx-tsc` where TypeScript reports them in
  a .ts file, once. The output prints the modifiers of a class member or a
  parameter property in the order the source has them, where esrap wrote them in
  an order of its own: `static override m() {}` printed as
  `override static m() {}`, which TypeScript reports (TS1029) and Babel rejects,
  so a Solid build failed on it, and `public abstract m()` as
  `abstract public m()`. The editor's code maps each modifier, so TypeScript's
  error on one shows at it: `abstract async m()` (TS1243), `private abstract m()`
  (TS1243), `accessor static x` (TS1029) and an `async` method in a
  `declare class` (TS1040) showed nothing before. The compiler reports the
  modifier errors of an `accessor` property that it reported nothing for, at
  TypeScript's place: `accessor` before `static`, `override`, `abstract` or
  `readonly` (TS1029), or with `readonly` or `declare` (TS1243), whose source
  order esbuild and Babel reject. It reports an `async` constructor as TypeScript
  does, TS1089 at the `async`, where it threw
  `Constructor can't be an async method` at the name. An `async` before a method's
  access modifier, `static`, `override` or `abstract`, which TypeScript reads as a
  modifier too, is no longer a syntax error: `async abstract m()` is TS1243 at the
  `async` and `async static m()` TS1029 at `static`, as in TypeScript, and the
  method is async. The Prettier plugin formats those as Prettier's `typescript`
  parser does, and rejects an `async` constructor, as it does.
- Updated dependencies
  [[`c795641`](https://github.com/tsrx-org/tsrx/commit/c795641ae2677dde316f91dade4fa0131ab60a40),
  [`4137330`](https://github.com/tsrx-org/tsrx/commit/413733092ce7291b792c656ac30a7958ff3643d9)]:
  - @tsrx/core@0.6.9

## 0.7.8

### Patch Changes

- Updated dependencies
  [[`f86f19e`](https://github.com/tsrx-org/tsrx/commit/f86f19e3056d2aaae8ea3c7494effbba57b12a45),
  [`57de0fc`](https://github.com/tsrx-org/tsrx/commit/57de0fccba61bc6f9d93e4d7540e73d770fd50a3),
  [`7607d2b`](https://github.com/tsrx-org/tsrx/commit/7607d2b1bc87622b60aeefa4362669c76b8f87c9),
  [`2913244`](https://github.com/tsrx-org/tsrx/commit/291324419187552e6ab75b4567b425e04d85befc)]:
  - @tsrx/core@0.6.8

## 0.7.7

### Patch Changes

- Updated dependencies
  [[`1c05e13`](https://github.com/tsrx-org/tsrx/commit/1c05e13519bb63260ab00e385222c3a4ad5ade11),
  [`c610ad5`](https://github.com/tsrx-org/tsrx/commit/c610ad5133602eaf2e73b038dca6dc77def29bb1),
  [`cc100ea`](https://github.com/tsrx-org/tsrx/commit/cc100ea1da0b5ec9746af40184da8c0778d1036b),
  [`d9c2a14`](https://github.com/tsrx-org/tsrx/commit/d9c2a14eb0211dc932b164380509d21e1e4dff8b)]:
  - @tsrx/core@0.6.7

## 0.7.6

### Patch Changes

- Updated dependencies
  [[`981b167`](https://github.com/tsrx-org/tsrx/commit/981b1677af270e1b1665f17fb9358f2e260d4533),
  [`e0ba2b7`](https://github.com/tsrx-org/tsrx/commit/e0ba2b797fdd42a4770be2b486d8e92a03f71641)]:
  - @tsrx/core@0.6.6

## 0.7.5

### Patch Changes

- Updated dependencies
  [[`efee772`](https://github.com/tsrx-org/tsrx/commit/efee77286586a77c15ddcaf4294f4247ecb84d18),
  [`7e7fb73`](https://github.com/tsrx-org/tsrx/commit/7e7fb7361e62df0368dca7444c20b7a20b312a57),
  [`b274983`](https://github.com/tsrx-org/tsrx/commit/b274983a48d0a9d08724b98e51d18e9ac797827b),
  [`c4e6c8f`](https://github.com/tsrx-org/tsrx/commit/c4e6c8f0c1be4b82de6f86ce501f0b31c1245304),
  [`a3328f9`](https://github.com/tsrx-org/tsrx/commit/a3328f90581dfd159ef9c79cbb1f790ee7b009a3)]:
  - @tsrx/core@0.6.5

## 0.7.4

### Patch Changes

- Updated dependencies
  [[`bd00fda`](https://github.com/tsrx-org/tsrx/commit/bd00fda786d00d3cd3d10208b8deba6139ac8dea),
  [`2553f96`](https://github.com/tsrx-org/tsrx/commit/2553f968fecff3456ffbc7c5363a8847c7492417),
  [`4500db9`](https://github.com/tsrx-org/tsrx/commit/4500db9b8b23a995f24390729632f11d759859df)]:
  - @tsrx/core@0.6.4

## 0.7.3

### Patch Changes

- Updated dependencies
  [[`f50dd3e`](https://github.com/tsrx-org/tsrx/commit/f50dd3ed94cc659ff733c82b66e148357d9b1a35)]:
  - @tsrx/core@0.6.3

## 0.7.2

### Patch Changes

- Updated dependencies
  [[`d219afc`](https://github.com/tsrx-org/tsrx/commit/d219afc59b8a9dfe5c43d7a0dde75c14ff2a6049)]:
  - @tsrx/core@0.6.2

## 0.7.1

### Patch Changes

- [#1335](https://github.com/tsrx-org/tsrx/pull/1335)
  [`dcf9704`](https://github.com/tsrx-org/tsrx/commit/dcf9704fd1c1e7ead0e608a1faaa4316ce4e462e)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `pending` block on a
  plain `try` (not `@try`) is now an error on the React, Preact, Solid, Vue and
  Hono targets: TS1472 (`'catch' or 'finally' expected.`) at `pending`, where
  TypeScript reports it. So is a reset parameter after a plain `catch` parameter,
  `catch (e, reset)`: TS1005 (`')' expected.`) at the comma. Both compiled with no
  error before, the `pending` block and the reset parameter left out, so a `try`
  with only a `pending` block compiled to JavaScript that doesn't parse. A
  collecting or loose compile records the error and keeps the `pending` block's
  code in a `finally` block, so the editor reports TS1472 at `pending` instead of
  failing to compile the file, and still checks that code. The parser still reads
  both for `@tsrx/ripple`, which compiles them.

  The Prettier plugin now prints a plain `try`'s `pending` block, which formatting
  deleted before.

- Updated dependencies
  [[`1668091`](https://github.com/tsrx-org/tsrx/commit/1668091afe1eb8e59bdca59621b11aee3ce40e5c),
  [`760f9fe`](https://github.com/tsrx-org/tsrx/commit/760f9fe5bc5bf51b8eec56743da154f88160a08a),
  [`7e4aaf0`](https://github.com/tsrx-org/tsrx/commit/7e4aaf007deda3af77f24a7daf38ba196802c5d1),
  [`3376fa2`](https://github.com/tsrx-org/tsrx/commit/3376fa2ad40d6ba7cf43845c17e0a10dd130dd89),
  [`440bd21`](https://github.com/tsrx-org/tsrx/commit/440bd21bedc3e32a939f7cd9130bc6e0728ab6cd),
  [`1148a6e`](https://github.com/tsrx-org/tsrx/commit/1148a6e66512d73b21ae36c1497032f9fa6076d4),
  [`462cdbb`](https://github.com/tsrx-org/tsrx/commit/462cdbb17b8f5e2696fe59c02db26313331d7b5b),
  [`522adf4`](https://github.com/tsrx-org/tsrx/commit/522adf487da2e085cd72f4623934e53cde8b335c),
  [`af56597`](https://github.com/tsrx-org/tsrx/commit/af56597e28b606a56a0864bb4401b50520e729fa),
  [`ab88cd8`](https://github.com/tsrx-org/tsrx/commit/ab88cd80e8109ca8273383328ed40de180674dba),
  [`dcf9704`](https://github.com/tsrx-org/tsrx/commit/dcf9704fd1c1e7ead0e608a1faaa4316ce4e462e),
  [`463bd99`](https://github.com/tsrx-org/tsrx/commit/463bd999b2ae1b9c686ad989ff0bd5298964773f),
  [`1c472c2`](https://github.com/tsrx-org/tsrx/commit/1c472c26802cef015346b2a82d1f66863f1c3ca7),
  [`55cb0b1`](https://github.com/tsrx-org/tsrx/commit/55cb0b1640918979802fff5eb053078d21eaf863),
  [`ba3db46`](https://github.com/tsrx-org/tsrx/commit/ba3db468c6b2bf067374ddcb6ded12381b8d9bf3),
  [`a0e9a7a`](https://github.com/tsrx-org/tsrx/commit/a0e9a7a85a2f478fa63b05f085c9952a1fe317b4),
  [`10059ac`](https://github.com/tsrx-org/tsrx/commit/10059ac90e00ab4dbeb6aa26dc96de5b2795672a),
  [`2015571`](https://github.com/tsrx-org/tsrx/commit/20155718ffe8c8d445dd93729168d8a888a5e7bb),
  [`fb920eb`](https://github.com/tsrx-org/tsrx/commit/fb920eb190d03ee81dc4b2b2ee57cddc93333429),
  [`a0f7749`](https://github.com/tsrx-org/tsrx/commit/a0f77497f4370b2ff04412b35f8b3f0a0c0748a8)]:
  - @tsrx/core@0.6.1

## 0.7.0

### Patch Changes

- [#1255](https://github.com/tsrx-org/tsrx/pull/1255)
  [`c28d0b7`](https://github.com/tsrx-org/tsrx/commit/c28d0b7356b9c4456cbe4009c5ea2d38260d7660)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Type arguments after a
  dynamic tag, as in `<{Tag}<T> />`, now parse and report TSRX2033 on every
  target, which says to declare a typed alias above the element:
  `const Typed = Tag<T>;`, then `<{Typed} />`. Most of them used to fail with
  "Unexpected token". Inside an element's `{ }`, such as
  `<div>{<{Tag}<string> />}</div>`, they parsed and compiled, but the editor's
  code passed them to the dynamic helper, so they typed the helper instead of the
  tag's props; that is now an error too. Collect mode and the editor record the
  error and leave the type arguments out of the generated code. The Prettier
  plugin reports the error instead of formatting the file, as it does for
  TSRX2014.

  Migration: declare a typed alias with an instantiation expression above the
  element, `const Typed = Tag<string>;`, and use `<{Typed} />`.

- [#1122](https://github.com/tsrx-org/tsrx/pull/1122)
  [`3c510ee`](https://github.com/tsrx-org/tsrx/commit/3c510ee11929af366393ce5aa582d72c1c38d3a8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - More parse errors now
  have the code and position TypeScript reports for the same source, instead of
  the code TSRX read from acorn's message:

  - A missing `;` after a statement (`x = 1 2;`, `import "m" x;`) is TS1005
    `';' expected.`, and `',' expected.` after a variable declaration's
    declarator, instead of TS1012 `Unexpected token`. After a lone name (`a b;`)
    it's TS1434 `Unexpected keyword or identifier.` at the name, or TS1435 with
    the keyword TypeScript takes it for (`cosnt x = 1;`, `constructr x;`). A
    modifier that starts no statement (`accessor x;`, `readonly x;`) is TS1128
    `Declaration or statement expected.`
  - `import` after `new` (`new import.meta`) is TS1109 `Expression expected.`
  - A `let`, `const` or `using` declaration after `if (…)` or a loop head
    (`if (a) let x = 1;`) is TS1156, which collecting parses record. After a label
    it's TS1344 `'A label is not allowed here.` at the label (`l: let x = 1;`),
    then TS1156 when the label itself follows `if (…)` or a loop head, as in
    TypeScript; the formatter formats it, as Prettier does.
  - A word reserved in strict mode used as a name (`let`, `interface`, `public`,
    `static`, `yield`, …) is TS1214, or TS1213 inside a class, instead of TS1212.
    Collecting parses (the editor and the formatter) now record it and keep
    parsing for every such word, not only `let`, so the formatter formats
    `class public {}` as Prettier does. A `let` or `const` declaration named `let`
    also reports TS2480, but not a function named `let`. In an ambient context
    (`declare const public: number;`), or as the name an export specifier exports
    (`export { public }`), there's no error, as in TypeScript, and a parameter
    property modifier on a function's parameter in an ambient context
    (`declare function f(private x: number): void;`) is TS2369 at the modifier, in
    a strict compile too.
  - A parameter after a rest parameter is TS1014 at the `...`, and an element
    after a rest element of a destructuring pattern TS2462 (at the name in an
    arrow function's parameters, and at each such rest element), instead of TS1013
    at the comma. TS1013 stays for a trailing comma.
  - A call of `import.<name>` (`import.foo()`) is TS18061, naming the property
    without its escapes; without a call it stays TS17012. The formatter refuses
    both, as Prettier does.
  - Type arguments after `?.` with no call (`` a?.<T>`c` ``) report TS1358 or
    TS1005 `'(' expected.` at the token after them, or TS1003
    `Identifier expected.` at the `<` where TypeScript reads no type arguments
    (`a?.<T>[0]`), where the error said `Unexpected token (1:NaN)`.

- [#1276](https://github.com/tsrx-org/tsrx/pull/1276)
  [`f38319a`](https://github.com/tsrx-org/tsrx/commit/f38319a6a0f5a133ca0eb9efc864d9e3c69bee4f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A declaration's
  modifiers now report only the error TypeScript reports, in a collecting parse
  (the editor) too. `declare public class A {}` in a `declare namespace` is TS1038
  at the inner `declare`, without a TS1044 for `public`, and
  `public private class A {}` is TS1044 at `public` only. The formatter still
  refuses code whose modifiers the tree leaves out, which it now reads from the
  declaration's metadata.

- [#1137](https://github.com/tsrx-org/tsrx/pull/1137)
  [`7484f21`](https://github.com/tsrx-org/tsrx/commit/7484f2135be256f099f6e27af704e894b09ee260)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Some mistakes
  TypeScript reports from its checker are now reported, or recorded in the editor
  instead of failing the whole file:

  - Two default exports that can't merge (`export default 1; export default 2;`)
    report TS2528 at each, and a name that two export specifiers or `export * as`
    export reports TS2300 at each, as TypeScript's binder does. Before, both
    compiled without an error.
  - `import type a, { b } from 'a'` reports TS1363 at `type`. Before, it compiled.
  - `import type A = B.C;` reports TS1392 at the declaration, and the editor
    records it and keeps the file's tree. Before, it threw at `B.C` in every mode.
  - A function body in an ambient context (`declare function f() {}`, a function
    in a `declare namespace`) reports TS1183 at the body, and the editor records
    it and keeps the function. Before, it threw at the function's start in every
    mode.

  The formatter refuses TS1363, TS1392 and TS1183, as Prettier does (Prettier
  formats a function body in a `declare namespace`, which the formatter still
  refuses).

- [#1191](https://github.com/tsrx-org/tsrx/pull/1191)
  [`15899ed`](https://github.com/tsrx-org/tsrx/commit/15899ed7a3e324f842e5f1662ac3b2c53dbf2605)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - More exports that
  TypeScript's binder declares twice now report its error, at the same places.
  Before, these compiled without an error, or with another code:

  - Two `export =` assignments report TS2300 `Duplicate identifier 'export='.` at
    each.
  - Duplicate exports inside a `declare namespace`, a `declare module "m"` or a
    `declare global` body report TS2300 or TS2528, as at the top of a module.
  - A string export name is the same name as the identifier it spells:
    `export { a as "b" }; export { c as b };` reports TS2300 at each, named as
    written.
  - `export * as default` twice reports TS2300, not TS2528: it exports a name, not
    a default export.
  - A default-exported function is declared before the other statements, as in
    TypeScript, so `export default x; export default function f() {}` reports
    TS2528 at `x` and at `f`.
  - A parenthesized default export (`export default (a)`) is an expression,
    reported at `export`, not an alias of `a`.
  - `import type a, {} from 'a'` reports TS1363 at `type`, as
    `import type a, { b } from 'a'` does. The formatter refuses it, as Prettier
    does.

- [#1092](https://github.com/tsrx-org/tsrx/pull/1092)
  [`b2af266`](https://github.com/tsrx-org/tsrx/commit/b2af26663e24648ca777a6893b2e66b67d5c4d28)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The parser reports
  these modifier mistakes with TypeScript's error code and position, the same way
  in a normal compile and in the editor:

  - `declare` directly inside an ambient namespace or module reports TS1038, as
    TypeScript does. Before, the parser reported nothing unless another modifier
    came with it.
  - A modifier before a class `static` block (`public static {}`) is TS1184 at the
    modifier. Before, it threw a different message after the `{`, even in the
    editor. A decorator before a `static` block (`@dec static {}`) is now TS1206.
    The formatter prints both as `static {}`, as Prettier does.
  - A parameter property on a method, an accessor, an object literal's method, or
    a constructor without a body (`m(public a) {}`) is TS2369, as it already was
    on a function. The formatter now refuses these, as Prettier does.
  - `abstract` before a declaration other than a class inside a block
    (`function f() { abstract interface I {} }`), or in the body of an `if` or a
    label, is TS1184, not TS1242. The formatter still refuses it, also after a
    `declare` whose error TypeScript reports first
    (`{ declare abstract function f(): void; }`).
  - Between `abstract` and `declare` in an ambient namespace, the first one
    reports its error, TS1242 or TS1038, as TypeScript does.
  - `static constructor(…) {}` is TS1089 at `static`, and takes parameter
    properties, as TypeScript reads a constructor there.
  - A modifier order or compatibility error (TS1029, TS1243) in a normal compile
    points at the modifier. Before, it pointed at the modifier's column on the
    first line of the file.

- Updated dependencies
  [[`2bc4f1f`](https://github.com/tsrx-org/tsrx/commit/2bc4f1fc5fcb9863c926ab3d01b0407e89bbf639),
  [`fb35a0b`](https://github.com/tsrx-org/tsrx/commit/fb35a0bf5bbea972889e2024b535d0fee3227856),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`2646239`](https://github.com/tsrx-org/tsrx/commit/26462399753081501e78478de7495d15775e411e),
  [`6eaee99`](https://github.com/tsrx-org/tsrx/commit/6eaee992105984b13c38f9de4edfd6ca99eae399),
  [`972010b`](https://github.com/tsrx-org/tsrx/commit/972010b3654c907baa25cf2f03e3cad9b3d6c6fd),
  [`dac81a4`](https://github.com/tsrx-org/tsrx/commit/dac81a418448476aa4ab60999096dc629627c9b4),
  [`677d574`](https://github.com/tsrx-org/tsrx/commit/677d5743b8cb3d3cd57504ef81f6323ef45b8399),
  [`72956b0`](https://github.com/tsrx-org/tsrx/commit/72956b0d9a4a55c56b210b1b7669f7e04a77709c),
  [`fe2c377`](https://github.com/tsrx-org/tsrx/commit/fe2c377664bdcac510bcd137b6468bec7efe9eeb),
  [`6297ffa`](https://github.com/tsrx-org/tsrx/commit/6297ffa6527f297de69edb95af7a74a87b804970),
  [`25e5844`](https://github.com/tsrx-org/tsrx/commit/25e58444734d535385f2ca4310445b34286369cb),
  [`8c6d037`](https://github.com/tsrx-org/tsrx/commit/8c6d037fdd16d28d871126bf48fba4b2583d9bbf),
  [`54e7644`](https://github.com/tsrx-org/tsrx/commit/54e7644d256f5506fbde84e35ee5e827aaef15ad),
  [`9d8ea3e`](https://github.com/tsrx-org/tsrx/commit/9d8ea3e61a0ed083af98269f703bb73e91421e64),
  [`73c170b`](https://github.com/tsrx-org/tsrx/commit/73c170b4d14f961ce49080c604e233886e71e79d),
  [`129825c`](https://github.com/tsrx-org/tsrx/commit/129825ce427fb80b31c6fcbb148d48781a83485f),
  [`c28d0b7`](https://github.com/tsrx-org/tsrx/commit/c28d0b7356b9c4456cbe4009c5ea2d38260d7660),
  [`827030c`](https://github.com/tsrx-org/tsrx/commit/827030cd1441ec3156414a54a1ab6d3de1f4c34b),
  [`b620e02`](https://github.com/tsrx-org/tsrx/commit/b620e02c284bfdf59c105c2e5d71b14f0cc84228),
  [`d0a00dc`](https://github.com/tsrx-org/tsrx/commit/d0a00dc54713b459a208fb2e044158a46b0143da),
  [`d5015d2`](https://github.com/tsrx-org/tsrx/commit/d5015d25b33980d0509ecccf04a341081fee70db),
  [`4d1def9`](https://github.com/tsrx-org/tsrx/commit/4d1def98977820da6206df0c189a7f525203298e),
  [`6165298`](https://github.com/tsrx-org/tsrx/commit/6165298529f192d72825c7905973ae2acc881921),
  [`ee70085`](https://github.com/tsrx-org/tsrx/commit/ee700855c0c7e14b58163f4693c1797be7e96772),
  [`33022ba`](https://github.com/tsrx-org/tsrx/commit/33022ba2356f9c375242b6edc63ce65fd6215b89),
  [`66a0791`](https://github.com/tsrx-org/tsrx/commit/66a079126a2604436eb2c934ad88f8b78c7c7bc5),
  [`2b465b4`](https://github.com/tsrx-org/tsrx/commit/2b465b432b515c07047e3eadeb66ff34df95de2d),
  [`8d1541b`](https://github.com/tsrx-org/tsrx/commit/8d1541ba83643e51f86b8f46d8034c56bd70d17c),
  [`3603935`](https://github.com/tsrx-org/tsrx/commit/36039352946b9466f337f00dbc4e0662ba78a395),
  [`c7dc4ef`](https://github.com/tsrx-org/tsrx/commit/c7dc4efa939153f7b800500f1ebdc71093066340),
  [`d18720d`](https://github.com/tsrx-org/tsrx/commit/d18720d75e143c26d015d9837fb5d1c860cc0cb9),
  [`9f90c6a`](https://github.com/tsrx-org/tsrx/commit/9f90c6ae8d85f4a65853d42382f5280e504c08f8),
  [`02e39f6`](https://github.com/tsrx-org/tsrx/commit/02e39f6bf7f0941bb5b7226a02cfadeb5f9ff264),
  [`a09bc3d`](https://github.com/tsrx-org/tsrx/commit/a09bc3dffac142c0a8adc347b0683f333b78a705),
  [`bbf7092`](https://github.com/tsrx-org/tsrx/commit/bbf70925ae7944ebba8275b2090247c1e333fe54),
  [`964899b`](https://github.com/tsrx-org/tsrx/commit/964899bd268e026dfe5f4832fb44c7cbb0b42141),
  [`55d2886`](https://github.com/tsrx-org/tsrx/commit/55d2886718cd9134b5c7e7c2ba4129a24d2d94b6),
  [`9ff7b5d`](https://github.com/tsrx-org/tsrx/commit/9ff7b5d5f80e7697896d91d5674ccccb389a890d),
  [`418dc53`](https://github.com/tsrx-org/tsrx/commit/418dc530f0897c9c9f54d61eed1269490d3b29aa),
  [`80316d9`](https://github.com/tsrx-org/tsrx/commit/80316d94773c91a182d15e3bca5e7965ebc225b0),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`135ce77`](https://github.com/tsrx-org/tsrx/commit/135ce776f67596af641c8f2772d0321dbd73274e),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`28440d7`](https://github.com/tsrx-org/tsrx/commit/28440d79a59d6cf54530f386471687f99e914ae8),
  [`3c510ee`](https://github.com/tsrx-org/tsrx/commit/3c510ee11929af366393ce5aa582d72c1c38d3a8),
  [`f38319a`](https://github.com/tsrx-org/tsrx/commit/f38319a6a0f5a133ca0eb9efc864d9e3c69bee4f),
  [`7484f21`](https://github.com/tsrx-org/tsrx/commit/7484f2135be256f099f6e27af704e894b09ee260),
  [`21edc74`](https://github.com/tsrx-org/tsrx/commit/21edc743be4622090b007d015c2f0d2699248777),
  [`3ef0076`](https://github.com/tsrx-org/tsrx/commit/3ef00761631d95ef9fcccbae2673df371d1a4c0d),
  [`15899ed`](https://github.com/tsrx-org/tsrx/commit/15899ed7a3e324f842e5f1662ac3b2c53dbf2605),
  [`b2af266`](https://github.com/tsrx-org/tsrx/commit/b2af26663e24648ca777a6893b2e66b67d5c4d28),
  [`6dbda19`](https://github.com/tsrx-org/tsrx/commit/6dbda190b1fa875d4d196b80c0dcc2903ad41b72),
  [`059ba30`](https://github.com/tsrx-org/tsrx/commit/059ba30018bb3a74d7fbaf2de2d88068c8b30636),
  [`829de73`](https://github.com/tsrx-org/tsrx/commit/829de739887b29e42dea5328b5fb370edf5bc58e),
  [`2aa4bf8`](https://github.com/tsrx-org/tsrx/commit/2aa4bf8b1e38e8be96e149a2b5ba5b6d3c727164),
  [`da9bec8`](https://github.com/tsrx-org/tsrx/commit/da9bec849cd988e39637654951864d1dba98cfc9),
  [`4bdbe57`](https://github.com/tsrx-org/tsrx/commit/4bdbe572d5e5e0ac4a746248f7b4a9109f52e02d),
  [`0fc3819`](https://github.com/tsrx-org/tsrx/commit/0fc3819e6c91a9cc8a2723737dd47f72374ae25f),
  [`357bbcc`](https://github.com/tsrx-org/tsrx/commit/357bbcc9967848cd48a3ddcc59a4b10ed59db3a1),
  [`644583f`](https://github.com/tsrx-org/tsrx/commit/644583f0abf521bf04b615e1394d96a3fd1f0d35),
  [`91d958d`](https://github.com/tsrx-org/tsrx/commit/91d958de44c9e582cd66a5b66aff6bb37ff0ece2),
  [`e0c07b5`](https://github.com/tsrx-org/tsrx/commit/e0c07b55b199acc4fe05b705255e79020b500376),
  [`6b60554`](https://github.com/tsrx-org/tsrx/commit/6b60554c73958e7b2d00f385760d533031417f1f),
  [`6b207b6`](https://github.com/tsrx-org/tsrx/commit/6b207b65e8a339d5fe301c60e72db271ffb9a572),
  [`2473538`](https://github.com/tsrx-org/tsrx/commit/247353854e918f119dafe88f6474a2738cb82ed8),
  [`baf1452`](https://github.com/tsrx-org/tsrx/commit/baf1452ef56f7e481112dd7138a69f9010f113c7),
  [`ab3d989`](https://github.com/tsrx-org/tsrx/commit/ab3d989a68c1c2d68a2d0bfa2a94c4b9019f3f6e),
  [`bb15638`](https://github.com/tsrx-org/tsrx/commit/bb156380f69d2a7fe23d7522a02580d3f4d276af),
  [`e9330ea`](https://github.com/tsrx-org/tsrx/commit/e9330ea841e6113e10be39980aae7c0ebfd4b63a),
  [`190f797`](https://github.com/tsrx-org/tsrx/commit/190f7970cf968c978b3e5df37b4e3a97c4e7efa5),
  [`0ee439a`](https://github.com/tsrx-org/tsrx/commit/0ee439a5d94e071ecae594229f61e9b5ee022296),
  [`56dd6f5`](https://github.com/tsrx-org/tsrx/commit/56dd6f573f9c7c822db9d33313317bed16f7fa45),
  [`10a8901`](https://github.com/tsrx-org/tsrx/commit/10a89015088a283db1f067ffe7803fef4e621859),
  [`1589310`](https://github.com/tsrx-org/tsrx/commit/1589310147fa30e065a10199e75092813ed4bb53),
  [`04ea4f0`](https://github.com/tsrx-org/tsrx/commit/04ea4f0bb85bc3fe25d09366cf04e70d809cc66e),
  [`0546961`](https://github.com/tsrx-org/tsrx/commit/0546961247f011b32370c6c16be3961b2bb5f533),
  [`42e3e49`](https://github.com/tsrx-org/tsrx/commit/42e3e4934d2beaa86d5048c303dfa27498599fec),
  [`70825fb`](https://github.com/tsrx-org/tsrx/commit/70825fb73774dce8753fcff7b6a8bbcdebe3a7fb),
  [`14a664d`](https://github.com/tsrx-org/tsrx/commit/14a664d8485a89c9cece8cc2080266cd89cc1329),
  [`f762c09`](https://github.com/tsrx-org/tsrx/commit/f762c09eea9f1071663bdc9d90524f21250132ff),
  [`ed8c38c`](https://github.com/tsrx-org/tsrx/commit/ed8c38c9fd948270d1136bf269f896402c0d359a),
  [`c07323a`](https://github.com/tsrx-org/tsrx/commit/c07323a54009fc3fbf95503de00d50ddb2b00725),
  [`4344150`](https://github.com/tsrx-org/tsrx/commit/4344150cc4786dd717c1df722370e519ad349647),
  [`c49216e`](https://github.com/tsrx-org/tsrx/commit/c49216e86d15b68c4d84f8763691418d74ad8744),
  [`fb35a0b`](https://github.com/tsrx-org/tsrx/commit/fb35a0bf5bbea972889e2024b535d0fee3227856),
  [`910dbae`](https://github.com/tsrx-org/tsrx/commit/910dbaea2d709ff2f53bf800042c8914bd336939),
  [`d3e8fe4`](https://github.com/tsrx-org/tsrx/commit/d3e8fe44c53fdc64030307dbaaca1448d591cc2e),
  [`e423279`](https://github.com/tsrx-org/tsrx/commit/e423279be7250a493c555bd98e243db4540d654e),
  [`5391890`](https://github.com/tsrx-org/tsrx/commit/539189010bd47564395b7ab2c7108e2b9cc53f76),
  [`5552aa5`](https://github.com/tsrx-org/tsrx/commit/5552aa5ff936fabbec7ee652155df64905968c6a),
  [`4885ba3`](https://github.com/tsrx-org/tsrx/commit/4885ba3808edf0b2a74bb84b880b9c7f4966e5de),
  [`1e58a65`](https://github.com/tsrx-org/tsrx/commit/1e58a65f2be6ff7d3aee1f4bff521d172b997159),
  [`228d7bd`](https://github.com/tsrx-org/tsrx/commit/228d7bd028e879cde8b481a0209d1c3449380c5f),
  [`5422ee1`](https://github.com/tsrx-org/tsrx/commit/5422ee180deb0422f0359629b0cdbf5533abf07b),
  [`c19818c`](https://github.com/tsrx-org/tsrx/commit/c19818ce37642c4508fb2ffd41a8325367d46c36),
  [`ab5a0ff`](https://github.com/tsrx-org/tsrx/commit/ab5a0ff13138746ade811808f27f52d34668ae3f),
  [`04ef167`](https://github.com/tsrx-org/tsrx/commit/04ef16724d4c3d0a85cebef45fbd081673987fa0),
  [`0246e95`](https://github.com/tsrx-org/tsrx/commit/0246e95f983c2efd83e3e99100d00a5ba24c9233)]:
  - @tsrx/core@0.6.0

## 0.6.3

### Patch Changes

- [#1054](https://github.com/tsrx-org/tsrx/pull/1054)
  [`0a967fc`](https://github.com/tsrx-org/tsrx/commit/0a967fcc3df20b9e9e22921ca90d604dd93cf7ec)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Import and export mistakes
  now report the errors TypeScript reports, instead of TS1012 `Unexpected token`:

  - A missing `from` reports TS1005 `'from' expected.`: `import { a } "./a.js"`,
    `export { a } "./a.js"` and `export * "./a.js"`. `import a "./a.js"` reports
    `'=' expected.`, because TypeScript reads a single name after `import` as the
    start of `import a = require(…)`. `export as N` reports
    `'namespace' expected.`.
  - A `from` written with an escape (`fr\u006fm`) reports TS1260
    `Keywords cannot contain escape characters.`.
  - A module specifier that isn't a string reports TS1141
    `String literal expected.`, and a missing one reports TS1109
    `Expression expected.`.
  - `import type "./a.js"` now reports `'=' expected.`. Before, it parsed as a
    type-only import. `import type from from "./a.js"` and
    `import type from = require("./a.js")` now parse as type-only imports of a
    binding named `from`, as in TypeScript.

  A deferred import with a default binding now reports TS18058
  `Default imports are not allowed in a deferred import.`, and one with named
  bindings TS18059 `Named imports are not allowed in a deferred import.`. Before,
  both reported TS18059 with one message. TypeScript reports both from its
  checker, so a collecting parse records them and goes on, as it does for a source
  phase import. A phase import from an inline module
  (`import defer * as ns from server`) reports TS1141 the same way.

  A deferred import without bindings (`import defer "./a.js"`) is still an error,
  now with TSRX's code TSRX4003 instead of TS18059. TypeScript accepts it without
  an error and leaves out `defer` (microsoft/TypeScript#64627), but the proposal
  allows only a namespace import.

  `import.defer()` and `import.source()` with an escape in the phase name now
  report TS1260 at the name, as TypeScript 7.1 does, instead of an error about
  `import.meta`.

  The formatter still refuses a deferred import with a default or named binding,
  as Prettier does.

- Updated dependencies
  [[`0a967fc`](https://github.com/tsrx-org/tsrx/commit/0a967fcc3df20b9e9e22921ca90d604dd93cf7ec),
  [`5d7314a`](https://github.com/tsrx-org/tsrx/commit/5d7314a0615d1dfcf5ba36cf832d7b4b656885e8),
  [`a420dd1`](https://github.com/tsrx-org/tsrx/commit/a420dd1bd2e3fe7d03d4e93eb666d7d070e7bdb5),
  [`5ce0b5f`](https://github.com/tsrx-org/tsrx/commit/5ce0b5fdff3f86abf578a685869d63b8dfb61f60)]:
  - @tsrx/core@0.5.5

## 0.6.2

### Patch Changes

- Updated dependencies
  [[`885adfb`](https://github.com/tsrx-org/tsrx/commit/885adfb87ddf6907d46e8a98267bdfdad5103d76),
  [`87dda2d`](https://github.com/tsrx-org/tsrx/commit/87dda2d5c8d6154ffe32e7494aaadfc8ac7a27aa),
  [`d2f42e8`](https://github.com/tsrx-org/tsrx/commit/d2f42e8e8403c1653c2928ac7b92c71ee04b9e42),
  [`7accf3c`](https://github.com/tsrx-org/tsrx/commit/7accf3c7fb0d56288827c1804a2d2c1fd1120bff)]:
  - @tsrx/core@0.5.4

## 0.6.1

No changes in this release.

## 0.6.0

### Patch Changes

- [#976](https://github.com/tsrx-org/tsrx/pull/976)
  [`0c97fb0`](https://github.com/tsrx-org/tsrx/commit/0c97fb08e40ff127849e83a9ab5192fe79a699a7)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep a non-breaking space
  typed before or after a `@{ … }` block that is an element's only child. The
  formatter took it for layout whitespace, hugged the block
  (`<section>@{ … }</section>`) and dropped the space, which renders. It now uses
  `isLayoutWhitespace` from `@tsrx/core`, so only spaces, tabs and line breaks
  count as whitespace, as in JSX.
- Updated dependencies
  [[`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`5abd474`](https://github.com/tsrx-org/tsrx/commit/5abd474b108bdd780cece1e88e02ccfec265aad4),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`f518cb9`](https://github.com/tsrx-org/tsrx/commit/f518cb91a120e8a368cece21efbc954135f99dfe)]:
  - @tsrx/core@0.5.3

## 0.5.2

### Patch Changes

- [#972](https://github.com/tsrx-org/tsrx/pull/972)
  [`a836f17`](https://github.com/tsrx-org/tsrx/commit/a836f1730d868f4a06b6de019d5c6ff1112db34e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - A `JSXText` node's `value`
  now has its character references decoded, as in every JSX parser, and `raw`
  keeps the text as written. Before, both held the text as written. For
  `<p>a &quot;b&quot; &amp; c</p>`:

  ```text
  value: a "b" & c
  raw:   a &quot;b&quot; &amp; c
  ```

  `value` also reads each CRLF line break as LF.

  Compiled and formatted output doesn't change: the compilers and the formatter
  print `raw`, and JSX's whitespace rules read it, so text that is only a
  reference, such as `<>&nbsp;</>`, is still text. A tool that prints JSX text
  from `value`, or decodes it again, should use `raw` instead, or `&amp;lt;`
  renders `<` instead of `&lt;`.

- Updated dependencies
  [[`a836f17`](https://github.com/tsrx-org/tsrx/commit/a836f1730d868f4a06b6de019d5c6ff1112db34e)]:
  - @tsrx/core@0.5.2

## 0.5.1

### Patch Changes

- [#967](https://github.com/tsrx-org/tsrx/pull/967)
  [`b213995`](https://github.com/tsrx-org/tsrx/commit/b213995b75c1c294d76efc20445e450b3b876eb7)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Read the strings that start a
  `@{ … }` function body as its directive prologue, as in a `{ … }` body. The
  parser now marks them as directives, so Prettier no longer wraps them in
  parentheses:

  ```diff
   function App() @{
  -  ('use client');
  +  'use client';
     <div>Hello</div>
   }
  ```

  `'use strict'` there with a parameter list that isn't simple is now TS1347, as
  it is in a `{ … }` body. A `@{ … }` value and a directive body aren't function
  bodies, so a string at their start still gets parentheses, as in a block.

- Updated dependencies
  [[`b213995`](https://github.com/tsrx-org/tsrx/commit/b213995b75c1c294d76efc20445e450b3b876eb7)]:
  - @tsrx/core@0.5.1

## 0.5.0

### Minor Changes

- [#944](https://github.com/tsrx-org/tsrx/pull/944)
  [`a341b65`](https://github.com/tsrx-org/tsrx/commit/a341b65b53f4603158dbe51f2a28a838eb596163)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Switch to a new formatter
  architecture that uses Prettier's own JavaScript and TypeScript printer, with
  custom printing for TSRX-specific syntax. JavaScript, TypeScript, and JSX
  formatting now follows Prettier, while the plugin handles `@{ ... }` blocks,
  template directives, shorthand props, scoped styles, script bodies, and comments
  between JSX children.

  The package name and configuration remain `@tsrx/prettier-plugin`. Existing
  projects may see formatting changes as the previous formatter's output is
  aligned with Prettier. Selection formatting, cursor preservation, and browser
  usage through `prettier/standalone` are supported.

  Notable formatting changes when upgrading:

  - **More consistent parentheses around multiline markup values.** Multiline JSX
    and TSRX values use Prettier's parenthesized layout:

    ```diff
    -const a = <div>
    -  <div>Hello</div>
    -</div>
    +const a = (
    +  <div>
    +    <div>Hello</div>
    +  </div>
    +)
    ```

    Assigned `<style>` blocks also gain parentheses, like other multiline JSX
    values: `const theme = (` followed by the style block and `);`. A function or
    arrow's `@{ ... }` body stays attached to its signature.

  - **String expressions in attributes keep their braces.** An authored
    `<div class={"card"} />` stays an expression instead of becoming
    `<div class="card" />`, matching Prettier's JSX formatting.
  - **Comments between JSX children stay in their intended positions.** Comments
    after an opening tag or between words are preserved instead of being dropped
    or moved after the text. For example, `<div>Hello /* note */ world</div>`
    keeps the comment between `Hello` and `world`.
  - **Embedded script bodies follow their declared language.** For example,
    `<script type="application/json">{"a":1}</script>` formats its body as
    `{ "a": 1 }`. JSON, HTML, and Markdown bodies use their matching Prettier
    parsers; browser consumers supply those plugins as described in the README.

  The Prettier peer dependency is now `>=3.6.0`, with no upper limit. Prettier
  3.9.9 or newer is recommended for more correct formatting; older versions have
  known compatibility gaps, including `prettier-ignore` on template outputs.

### Patch Changes

- [#950](https://github.com/tsrx-org/tsrx/pull/950)
  [`9cfadf4`](https://github.com/tsrx-org/tsrx/commit/9cfadf4c00dfee8cf546fe1ddbb68cda039d06a1)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Define each error message
  `@tsrx/core` reports once, with its code
  ([#947](https://github.com/tsrx-org/tsrx/issues/947)). The messages and codes
  don't change.

  - `@tsrx/core` exports the errors it reports as `TSRX_ERRORS`, for TSRX's own
    codes, and `TS_ERRORS`, for mistakes TypeScript also reports. An entry is
    `{ code, message }`, or, when its message takes values, a function of them
    that gives one, with the `code` too:
    `TS_ERRORS.MODIFIER_MUST_PRECEDE('export', 'abstract')`.
  - `error()` also takes an entry in place of a message and code.
  - The parser, the analysis and the transform give each error its code where they
    raise it, instead of looking it up by its message. Only acorn's and
    acorn-typescript's own messages are still looked up.
  - The `TSRX_*_ERROR` message exports are the messages of the matching entries.

  `@tsrx/solid`, `@tsrx/vue` and `@tsrx/hono` pass their own errors' codes where
  they raise them, and `@tsrx/prettier-plugin` finds a modifier before `export` by
  its position instead of its message.

- [#945](https://github.com/tsrx-org/tsrx/pull/945)
  [`1fe134b`](https://github.com/tsrx-org/tsrx/commit/1fe134b6316c0fd39688b012ebaaee125a9d2676)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Read the default of a rest
  element or rest parameter, as TypeScript's parser does, and keep it in the tree
  ([#770](https://github.com/tsrx-org/tsrx/issues/770),
  [#726](https://github.com/tsrx-org/tsrx/issues/726)):

  - `const [...a = 1] = b`, `const { ...a = 1 } = b` and `[...a = 1] = b` failed
    to parse in every mode. When collecting, TypeScript's TS1186
    `A rest element cannot have an initializer.` is now recorded at the `=`, and a
    compile throws it.
  - A rest parameter's default (`function f(...a: number[] = []) {}`, TS1048) was
    left out of the tree, so the formatter and the editor's virtual code dropped
    it. It's now kept.
  - In both cases the rest element's argument is an `AssignmentPattern` (for a
    rest parameter, with its `?` and type annotation on the target, as for a
    parameter with a default), so the formatter prints the default as written.

  A property after an object binding pattern's rest element
  (`const { ...a, b } = c`) threw in every mode. When collecting, it's now
  recorded at the comma, as for an array binding pattern, and the formatter
  formats it as Prettier does
  ([#771](https://github.com/tsrx-org/tsrx/issues/771)).

- Updated dependencies
  [[`00d47ed`](https://github.com/tsrx-org/tsrx/commit/00d47edc7469deb1fffc229c642136dd35abbb86),
  [`1b3bbe5`](https://github.com/tsrx-org/tsrx/commit/1b3bbe5722dec196f54632e768a920904581568a),
  [`20b17fd`](https://github.com/tsrx-org/tsrx/commit/20b17fd8b8a255e1b32eef17183f710b5b04d4af),
  [`bf793b1`](https://github.com/tsrx-org/tsrx/commit/bf793b13bdc05169b98a7c452df37ae2af4ca953),
  [`9cfadf4`](https://github.com/tsrx-org/tsrx/commit/9cfadf4c00dfee8cf546fe1ddbb68cda039d06a1),
  [`42d62c7`](https://github.com/tsrx-org/tsrx/commit/42d62c703d55fb73c49637ad6ee1e79ffe64e5d9),
  [`de88f59`](https://github.com/tsrx-org/tsrx/commit/de88f59036b5ff6824d85b15d032f79d0b9e36bc),
  [`21bb71e`](https://github.com/tsrx-org/tsrx/commit/21bb71eb3ce94d0ba187b59bf5df9f7902582a49),
  [`f78fada`](https://github.com/tsrx-org/tsrx/commit/f78fadacacff187b666014af086a7b0f3d01430c),
  [`b52c55f`](https://github.com/tsrx-org/tsrx/commit/b52c55f38126ecc76b61dd47c4e8a5aee6c0687e),
  [`454de56`](https://github.com/tsrx-org/tsrx/commit/454de565b60207d4daa8f649e02f3d34deea5ac6),
  [`1fe134b`](https://github.com/tsrx-org/tsrx/commit/1fe134b6316c0fd39688b012ebaaee125a9d2676),
  [`c70964d`](https://github.com/tsrx-org/tsrx/commit/c70964d76055f1bea742bc15b66044042ef5bfcd),
  [`1555269`](https://github.com/tsrx-org/tsrx/commit/1555269944da6e0bdbc7623afea8339d8b737af4),
  [`83c64d3`](https://github.com/tsrx-org/tsrx/commit/83c64d3073e532afdc13c60e25862e316e3e6248),
  [`3aa3b30`](https://github.com/tsrx-org/tsrx/commit/3aa3b30e7eda90482bd933cf6484d6beed60f742),
  [`fec1d81`](https://github.com/tsrx-org/tsrx/commit/fec1d8133898c043ebf71717f5b666c6357b99b6),
  [`0212b6f`](https://github.com/tsrx-org/tsrx/commit/0212b6f5eee220a90014eb57eb34926b1e71b8a9),
  [`c3a3200`](https://github.com/tsrx-org/tsrx/commit/c3a320061861625161f58380d26f2eb61c110fcc),
  [`87df3f4`](https://github.com/tsrx-org/tsrx/commit/87df3f4dac6064b33fbce4f0d7994fd2f31269c6),
  [`41be7e8`](https://github.com/tsrx-org/tsrx/commit/41be7e80e576b548448ee836b0e14d9747e63512),
  [`fcc3dc8`](https://github.com/tsrx-org/tsrx/commit/fcc3dc8151d9da9ae7813854de6876aa69c655f6),
  [`d9e9110`](https://github.com/tsrx-org/tsrx/commit/d9e911015458d677a342f70699e4ce45406b785b),
  [`1091170`](https://github.com/tsrx-org/tsrx/commit/10911705ab6ab4203c42f4bf329f00b16334fc00),
  [`4005d38`](https://github.com/tsrx-org/tsrx/commit/4005d382dba64b7b2e570b3b135a1687139d7aba),
  [`2c964db`](https://github.com/tsrx-org/tsrx/commit/2c964dbe23fe1bdae42e9f9c6329dc3bf1ec03b8),
  [`8eeec66`](https://github.com/tsrx-org/tsrx/commit/8eeec666600f8fc431f78c0040103a1c1314ce09),
  [`c8ec9cc`](https://github.com/tsrx-org/tsrx/commit/c8ec9cc0bfa3c1986ac23f6e3bd67cddf971848b),
  [`c9469b3`](https://github.com/tsrx-org/tsrx/commit/c9469b3bfe1ab5fd1f8ed615fe84ba094ac8ffac),
  [`d746930`](https://github.com/tsrx-org/tsrx/commit/d7469303cbc6ca6c4679251a0ee30eda04f744c8),
  [`e3a627a`](https://github.com/tsrx-org/tsrx/commit/e3a627ae47a5b7440959e174eeb78c07778f6148),
  [`c4fa258`](https://github.com/tsrx-org/tsrx/commit/c4fa258840b04b226f9f527d22b8b5401bdb13af),
  [`b98651c`](https://github.com/tsrx-org/tsrx/commit/b98651c0173b3cacc9d53650a6625e08afedb48f),
  [`d16852a`](https://github.com/tsrx-org/tsrx/commit/d16852a725f7ed3114ba52a9f78b7fec163c4169),
  [`5508243`](https://github.com/tsrx-org/tsrx/commit/5508243824b9984184dd936684a76e67d669d931),
  [`3ea944c`](https://github.com/tsrx-org/tsrx/commit/3ea944c41c0fb35d9118f337cfa68cee1b1424ac),
  [`d1785a1`](https://github.com/tsrx-org/tsrx/commit/d1785a10fda6517901795dc19e8560a09d1bb50e),
  [`f73b676`](https://github.com/tsrx-org/tsrx/commit/f73b676036673cb81975dae7f50ae65c6e4af358),
  [`4701beb`](https://github.com/tsrx-org/tsrx/commit/4701beb167f160945836bb9cc122aa6779bd682d),
  [`4b38c47`](https://github.com/tsrx-org/tsrx/commit/4b38c47d28e84437e074306c31d90324ccac4ffa),
  [`4a5d385`](https://github.com/tsrx-org/tsrx/commit/4a5d3859e47e6a9ad82cb8a7343f52b56bf23218),
  [`b3f3b03`](https://github.com/tsrx-org/tsrx/commit/b3f3b0384ac7ac94dcc4c6efb6b1c455433cd1bc),
  [`1dd7288`](https://github.com/tsrx-org/tsrx/commit/1dd728863fa9f945c972e94b85925e62854ede52),
  [`a5beb97`](https://github.com/tsrx-org/tsrx/commit/a5beb9773e9169d546a1a10623806ea2ec811404),
  [`944a943`](https://github.com/tsrx-org/tsrx/commit/944a943394c9fea12ea72a4e871726c172613136),
  [`9338fdd`](https://github.com/tsrx-org/tsrx/commit/9338fdd35760c4743cf1a79373c8dd2e27849e3b),
  [`2933f42`](https://github.com/tsrx-org/tsrx/commit/2933f427c289a958d108208262716d828d7dbd67),
  [`d02b7e6`](https://github.com/tsrx-org/tsrx/commit/d02b7e6119462890b27f4506d9c5d8eb5258e650),
  [`a7327be`](https://github.com/tsrx-org/tsrx/commit/a7327be124f3a5f8870acd28b46b67aac9d9691d),
  [`d1f89bd`](https://github.com/tsrx-org/tsrx/commit/d1f89bdd27e60ed41b103e546b7b8c280f24fff8),
  [`e82305f`](https://github.com/tsrx-org/tsrx/commit/e82305f84078a5f21f902a30b5cd65e8cb7f633f),
  [`94b9f91`](https://github.com/tsrx-org/tsrx/commit/94b9f91a6279cd3ff03f9c9bf54fe39cf64835e0),
  [`883a8b6`](https://github.com/tsrx-org/tsrx/commit/883a8b622c5e830433244155e13029038fae26a7),
  [`935dfe4`](https://github.com/tsrx-org/tsrx/commit/935dfe4242a07abf54d994afe3e87b9582c3ac2a),
  [`927aa91`](https://github.com/tsrx-org/tsrx/commit/927aa91ae42f06dca2a1a8809bc4149600eb60c9),
  [`3a33f71`](https://github.com/tsrx-org/tsrx/commit/3a33f7154fb8995e5cd5dc60847c8b07ce98eee9),
  [`fd9481c`](https://github.com/tsrx-org/tsrx/commit/fd9481c43470daf1cb335b74772b97886f0d8646),
  [`b51a77e`](https://github.com/tsrx-org/tsrx/commit/b51a77e08ebf686ca23eddcee6ae2ac26128e58a),
  [`3a355da`](https://github.com/tsrx-org/tsrx/commit/3a355daf22b4f9973e0e63f875de7c03fc0a2c45)]:
  - @tsrx/core@0.5.0

## 0.4.12

### Patch Changes

- [#302](https://github.com/tsrx-org/tsrx/pull/302)
  [`36e131a`](https://github.com/tsrx-org/tsrx/commit/36e131ab416f96647a6b2fbe8b6c2dcdc7a39f6c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Comments in class static
  blocks, namespaces, `@{ … }` code blocks, interfaces, enums, and type literals
  now attach to the statements and members they belong to, as they already did in
  a function body:

  - A block comment on the same line as the next statement now leads that
    statement. `a; /** @type {Foo} */ (x).y();` used to attach the comment to
    `a;`, so the formatter printed `a; /** @type {Foo} */` and then `x.y();`,
    dropping the JSDoc cast. In a code block, a block comment before the rendered
    element on its line now leads the element.
  - A JSDoc comment on the same line as the next interface or enum member now
    documents that member. `a: 1; /** @deprecated */ b: 2;` used to print as
    `a: 1 /** @deprecated */;`, which deprecated `a` instead of `b`.
  - A comment after the last statement of a static block or namespace, or after
    the last member of an interface or enum, stays inside it. It used to move
    after the closing `}`.
  - The comments of an empty static block, namespace, `declare global` block,
    interface, enum, or type literal stay inside it. They used to move after the
    block.

  The formatter also keeps blank lines between the statements of a static block.

- [#309](https://github.com/tsrx-org/tsrx/pull/309)
  [`ce6bd8d`](https://github.com/tsrx-org/tsrx/commit/ce6bd8dae8693096f344c5b0b9bfa9abe66cdcdf)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The parser no longer attaches
  comments to a `;` empty statement in a statement list, as in Prettier. The
  statement before or after it takes the comment, and when a list has only empty
  statements, its block or file does. Before, the formatter printed such a comment
  on a line of its own with a stray leading space, and the next pass moved it
  again. `a; ; // note` now formats as `a; // note`. In a `switch` case the
  comment was deleted. An empty statement that is a clause's body, as in
  `if (ready) ; // note`, keeps its comments.

  The formatter also keeps the comments of a file that has nothing else. Before,
  it printed an empty file.

- [#495](https://github.com/tsrx-org/tsrx/pull/495)
  [`e927446`](https://github.com/tsrx-org/tsrx/commit/e9274468033a347f4b54b4c5b0a37e725f242da6)
  Thanks [@leonidaz](https://github.com/leonidaz)! - JSX spread children
  (`<div>{...children}</div>`) now parse, in templates and in plain TSX, instead
  of failing with `Unexpected token`, so the formatter, the ESLint parser, and the
  editor can read a file that has one. They are still not supported: every target
  now reports `tsrx-jsx-spread-child` at the spread child, "JSX spread children
  (`{...items}`) are not supported. Render the array as an expression child
  instead: `{items}`." A compile fails with it, and the editor shows it while
  keeping the spread child in its virtual TypeScript.

  The formatter prints spread children like Prettier does, with the spread
  expression's comments inside the braces.

  A spread as an attribute value (`<a b={...c} />`) or as a dynamic tag name
  (`<{...c} />`) is still a parse error, now with a message that says so.

- [#500](https://github.com/tsrx-org/tsrx/pull/500)
  [`b30a4ed`](https://github.com/tsrx-org/tsrx/commit/b30a4ed8769958b86fda39d1492a35b4a229d363)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The parser reads two more
  element shapes the way TypeScript does:

  - An element or fragment with whitespace or a comment after its `<` (`< div>`,
    `<  >`, or `<` with a comment on the next line) now starts at the `<`, and so
    does its opening tag. It used to start inside the gap, with a negative column
    when the gap crossed a line, so its editor mappings started in the gap and the
    comment ended up before the node that contains it. Like Prettier, a comment
    before the tag name now leads the name, and one between a fragment's `<` and
    `>` dangles on the opening fragment.
  - An operator on the line after an element or fragment that starts a statement
    continues the expression, as it does on the element's own line (`<div />` with
    `> 5;` or `? a : b;` on the next line). These used to fail with
    `Unexpected token`, and `+ 1` or `- 1` on the next line split off into a
    separate statement. As in TSX, a `/` on the next line divides, so a regular
    expression that starts the next line needs a `;` after the element. `as` and
    `satisfies` still continue only on the element's line, a `<` that starts the
    next line is still the next element, and a `@{ … }` code block's render node
    and template children don't change.

  The formatter keeps a comment between `<` and the tag name, or between a
  fragment's `<` and `>`, where it is, like Prettier (`</* note */ div>`), instead
  of moving it before the element. A line comment before the tag name, or a block
  comment on a line of its own, starts on the line after the `<`, since `<//`
  would read as a closing tag.

- [#452](https://github.com/tsrx-org/tsrx/pull/452)
  [`bff5325`](https://github.com/tsrx-org/tsrx/commit/bff53256b05142b033d7e1753862e518901bc15f)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The parser now accepts all
  the syntax that acorn supports instead of stopping at ES2022, and acorn is
  upgraded to 8.18.0:

  - A hashbang (`#!/usr/bin/env node`) on the first line. Compiled output and the
    editor's virtual TypeScript keep it as their first line, ahead of any import
    the compiler adds, and the formatter prints it as written instead of turning
    it into `///usr/bin/env node`. The Vite dependency scan adds its imports after
    the hashbang.
  - `using` and `await using` declarations, with or without type annotations and
    in `for...of` heads (`for (using x of y)`, `for await (await using x of y)`).
    Compiled output prints them unchanged. Like acorn, the parser rejects them in
    `for...in` heads.
  - The regular expression `v` flag (`/[\p{L}--[a-z]]/v`) and modifiers
    (`/(?i:a)b/`).

  These used to fail with `Unexpected character '!'`, `Unexpected token`,
  `Invalid regular expression flag`, or `Invalid group`, also in the Turbopack
  plugin's platform flag pass over plain JavaScript and TypeScript modules.

- [#404](https://github.com/tsrx-org/tsrx/pull/404)
  [`a7246b9`](https://github.com/tsrx-org/tsrx/commit/a7246b96d409708f3dedcab75f0dc045240e29c8)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The parser now accepts
  statements that TypeScript accepts around elements, and the formatter's
  `semi: false` output parses again:

  - `return <div />`, `throw <div />`, `yield <div />`, and `else <div />` parse
    after a semicolon-less statement that ends with an element with children
    (`const a = <span>x</span>`). They used to fail with `Unexpected token` or
    `A parse branch shortened the token context stack below its checkpoint`.
  - After a statement without a semicolon, an element on the next line starts a
    new statement even when a block comment comes before it on that line
    (`/* render */ <div />`), which is what the formatter prints with
    `semi: false`.
  - A statement in an `@case` or `@default` body can start with a regular
    expression or a template literal, and can divide. These used to fail with
    `Unexpected token` or `Unterminated template`.
  - The declarator of `const theme = <style>…</style>` (and the declaration,
    without a semicolon) ends after `</style>` instead of inside the CSS, so the
    formatter keeps the blank lines after an assigned `<style>` block with
    `semi: false`, and mappings and lint ranges cover the whole declarator.
  - Top-level markup that holds a `<style>` or `<script>` element parses when the
    file ends with a newline, so the formatter's output for it parses again. It
    used to fail with `Unterminated JSX contents`.

- [#427](https://github.com/tsrx-org/tsrx/pull/427)
  [`cb59a43`](https://github.com/tsrx-org/tsrx/commit/cb59a4378cf2403eef1b895343f92648e3112f3b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The parser reads the token
  after an element, `await`, a type, and the first token of a code block statement
  the way TypeScript does, so more valid source parses and the formatter's
  `semi: false` output parses again:

  - After a semicolon-less statement that ends with an element with children
    (`const render = (item) => <><Item /></>`), an element with attributes on the
    next line starts a new statement. It used to fail with `Unexpected token`.
  - A template literal after an element with children continues it as a tagged
    template, as after a self-closing element, instead of failing with
    `Unterminated template`.
  - A `/` after an element divides at the module top level and after an element
    with children (`const half = <span /> / 2`). It used to be read as text.
  - `await <div />` awaits the element instead of failing as a comparison, so the
    formatter's output for `await (<div />)` parses again.
  - In a `@{ … }` code block or a directive body, a setup statement can divide
    after its first token (`total / count > 1`, `(a) / b`). It used to fail with
    `Unterminated regular expression`.
  - A `@{ … }` code block used as a value can be divided (`@{ <b /> } / 2`). It
    used to fail with `Unterminated regular expression`.
  - An element on the line after a semicolon-less statement that ends with a type
    (`const x = y as Foo`, `let x: Foo`, `type T = Foo`) starts a new statement,
    as it does after `const x = y`. A `<` that starts a line inside a type is
    still a type operator.

- [#292](https://github.com/tsrx-org/tsrx/pull/292)
  [`73a5cd8`](https://github.com/tsrx-org/tsrx/commit/73a5cd821e190d36d17b1dcd8decd588cf0ef037)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Arrays now format the way
  Prettier formats them. An array breaks only when it doesn't fit on the line, or
  when every element is an object (or every element an array) with more than one
  entry. An array written across several lines that fits on one, such as
  `['a', 'b']`, now collapses to one line. A blank line between elements is kept
  only when the array breaks. Number-only arrays pack several numbers per line. An
  object inside an array prints like any other object, so a one-property object
  written across lines stays that way.

  A comment before an array element now stays with that element. The formatter
  used to print it after the previous element's comma and break the line, so the
  next pass attached it to the previous element and dropped a JSDoc cast
  (`[first, /** @type {Entry} */ (second)]` lost the cast on `second`).

  `trailingComma: "none"` now also applies to arrays with a blank line between
  elements, which used to print a comma after the last element with every setting.
  A trailing hole (`[1, 2, ,]`) still keeps the comma that creates it.

  Call arguments follow two more of Prettier's rules: an array after a lone arrow
  function (`useMemo(() => value, [deps])`) and a number-only array after other
  arguments break out with the other arguments instead of expanding in place. A
  declaration whose `= [` doesn't fit on its line breaks after the `=`.

- [#383](https://github.com/tsrx-org/tsrx/pull/383)
  [`24df857`](https://github.com/tsrx-org/tsrx/commit/24df857170f90418d10a42f0838d82bc16ba7d78)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Assignments, arrow functions,
  and call arguments now lay out like Prettier's.

  - Variable declarations, assignments, class fields, object properties, and type
    aliases pick their layout the way Prettier's `chooseLayout` does. A long
    string or member chain now moves below the `=`, a type alias keeps a type that
    can break by itself on the `=` line (`type T = Foo<` …), and a chain of three
    or more assignments puts each one on its own line.
  - A declaration with several declarators puts each declarator after the first on
    its own line once any of them has a value, and keeps a line comment after a
    declarator where it was.
  - A curried arrow function (`(a) => (b) => …`) that doesn't fit moves below the
    `=` as a whole or puts each arrow on its own line, instead of breaking the
    last parameter list.
  - An arrow function's expression body that doesn't fit starts on the line after
    `=>` instead of breaking inside itself. A conditional body prints in
    parentheses only while it stays on the `=>` line.
  - A last-argument arrow function keeps its parameters on the call's line and
    breaks after `=>` (`items.map((item) => ({` …). A leading function argument
    hugs the parentheses only when one short argument follows it, a React hook's
    dependency array can break by itself, and an argument list with a function
    after a broken object prints one argument per line, which also makes that case
    format the same way twice.
  - Test calls (`it("…", () => { … })`), `require("…")` calls, and AMD `define`
    calls keep their arguments on one line.
  - `declare` is no longer dropped from type aliases and interfaces.

- [#370](https://github.com/tsrx-org/tsrx/pull/370)
  [`b0cb8dd`](https://github.com/tsrx-org/tsrx/commit/b0cb8ddb72bdd2804ae7aad06bb6cc2e83fd2bec)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter now lays out
  statement and member lists, empty bodies, and loop headers the way Prettier
  does:

  - `for await` loops and `@for await` directives keep their `await`. It used to
    be dropped, which made the loop iterate synchronously.
  - An import is followed by a blank line only when the source has one.
  - A switch case keeps the blank lines between its statements, a comment after a
    statement or after `case x:` stays on that line, and a line comment after
    `case x:` above a lone block moves into the block. An `@case` body keeps its
    blank lines, and comments before `@case` and after its `}` are no longer
    deleted.
  - Interfaces, type literals, and enums keep one blank line between members where
    the source has one, and an interface or type literal member ends with its `;`
    before its trailing comment (`a: 1; /* note */`). With `semi: false`, an
    interface keeps the `;` that a bare `get`, `set`, or `static` property or a
    property before a call signature needs, and a multi-line type literal drops
    the others.
  - Every class member starts its own line, and a blank line between members is
    kept (it used to become a double space on one line). A class body with only
    comments keeps them; the parser now attaches them to the body.
  - An empty `for`, `while`, `do`, or `catch` (without `finally`) body prints as
    `{}`, and an empty block in a statement list prints its braces on two lines.
    Template directive bodies keep their layout.
  - The comments of an empty block, function body, interface, enum, type literal,
    or `@{ … }` code block print on consecutive lines, and a code block with only
    comments no longer starts with a blank line. A file with only comments keeps
    its blank lines.
  - A `for` header that doesn't fit puts each clause on its own line, and an empty
    test prints as `for (let i = 0; ;)`.

- [#367](https://github.com/tsrx-org/tsrx/pull/367)
  [`e404adf`](https://github.com/tsrx-org/tsrx/commit/e404adfa3bd3961092d593d01a20ea7edbe6bd72)
  Thanks [@leonidaz](https://github.com/leonidaz)! - More bracketed lists now
  break the way Prettier breaks them.

  - The parameters of class methods (including constructors, accessors, abstract
    and overload signatures, and methods in a `declare class`), interface and type
    literal method signatures, call and construct signatures, and function and
    constructor types break one per line when they don't fit, like the parameters
    of functions and arrows already did. A constructor with a parameter property
    (`private readonly a: string`) and more than one parameter always breaks, as
    in Prettier.
  - A lone simple type argument (`Promise<void>`, `useState<SomeType>`, a keyword
    type, or an object type) stays against its brackets instead of breaking onto
    its own line.
  - Array destructuring patterns and tuple types break one element per line, like
    array literals. A rest element at the end of a pattern gets no trailing comma.
  - An object stays expanded only when the source has a line break between its `{`
    and its first property, as with Prettier's default `objectWrap: "preserve"`.
    An object whose first property is on the `{` line collapses when it fits, and
    `objectWrap: "collapse"` is now supported. The same rule applies to type
    literals, mapped types, and import attributes. An object pattern that
    destructures a nested pattern breaks, except in a parameter list, and a
    destructuring pattern with renamed or defaulted properties breaks before the
    value on its right does. A union type now breaks only when one of its members
    must, not because a member spanned lines in the source.
  - Object patterns, type literals, mapped types, and import attributes follow
    `bracketSpacing`.
  - Mapped types break like Prettier's, keep `+readonly` and `+?`, and keep a
    comment written after their `{`, which used to be deleted.
  - A comment inside an empty array or object stays inside its brackets: a block
    comment stays inline (`[/* none */]`), a line comment breaks the literal. The
    parser now keeps these comments as inner comments of the empty literal.
  - Import attributes keep the `assert` keyword and an empty `with {}`, break like
    an object when they don't fit, and never break a lone `type` attribute.
  - An element written on one line whose children mix text and expressions now
    takes its final layout on the first pass. It used to break only the attributes
    first, then move the children onto their own lines on the next pass.

- [#466](https://github.com/tsrx-org/tsrx/pull/466)
  [`3e09ec2`](https://github.com/tsrx-org/tsrx/commit/3e09ec26a6783ddc8d3b19bdf38bed7c27249a08)
  Thanks [@leonidaz](https://github.com/leonidaz)! - More comments stay where they
  were written, the way Prettier places them.

  - Without a `;`, a comment after a statement whose value ends in parentheses,
    like `const x = a | (b >> 6) // note`, trails the statement. It no longer
    breaks the value over several lines on the first pass and joins it again on
    the next.
  - A comment in the type arguments of a call or a tagged template, in the type
    parameters or parameters of a generic arrow function, or before the test of a
    `case` stays there. It no longer moves to the call's first argument, the arrow
    function's return type, or the case's body. Comments in a template `@try`'s
    `@pending` block, and between it and `@catch`, are no longer dropped.
  - A line comment after the `{` of an import's named specifiers, as in
    `import d, { // note`, stays there on the next pass instead of moving to its
    own line.
  - A comment before `implements` in a class with nothing before the clause, like
    a class expression with no name, stays before the keyword, or after it when
    the class implements one type.

- [#486](https://github.com/tsrx-org/tsrx/pull/486)
  [`c491400`](https://github.com/tsrx-org/tsrx/commit/c49140047c104cb0e46a3e6736e3fb275753548f)
  Thanks [@leonidaz](https://github.com/leonidaz)! - More comments stay where they
  were written, the way Prettier places them.

  - A comment between the blocks of a `try` statement or a template `@try`, like
    `} // note` before `catch`, `finally`, `@pending`, or `@catch`, moves into the
    next block as its first line. It was deleted, or moved on each pass. A line
    comment after a `catch` parameter keeps the parameter on its own line, and a
    comment between `try` and its block stays there.
  - A comment after the last parameter, before a trailing comma or another comment
    (`function f(a, b /* note */,) {}`), is no longer deleted.
  - A comment at the end of a line after the `?` or `:` of a conditional
    expression or type stays before the operator, after the test or the first
    branch, instead of moving onto the next branch.
  - A comment before the `:` of a type annotation or return type
    (`let x /* note */ : T`) stays before the `:`. In a typed object pattern it no
    longer moves inside the braces.
  - A comment between an exported class's decorators and `class`, as in
    `@dec export /* note */ class A {}`, prints after the decorators, before
    `export`, instead of between `class` and the name.

- [#437](https://github.com/tsrx-org/tsrx/pull/437)
  [`d734bfa`](https://github.com/tsrx-org/tsrx/commit/d734bfa8178bda5708b171a32917913b5f56f023)
  Thanks [@leonidaz](https://github.com/leonidaz)! - More comments now stay where
  they were written, the way Prettier's comment handlers place them.

  - A comment at the end of a line that ends with a binary or logical operator
    stays after the operator (`a || // note`) instead of moving to its own line.
  - A comment inside parentheses after their last operand, on a line after it,
    stays inside the parentheses: in a unary operand like `!( … )`, or before the
    `)` of an `if` or `while` condition. It no longer moves out of them, for a
    condition between its `)` and the body's `{`, which took two passes to settle.
  - A comment on its own line before the `.name` of a member lookup prints before
    the `.`, and the member chain breaks one call per line, instead of printing
    after the `.`.
  - A comment between union members prints before the next `|`, and a block
    comment right before a union prints after the first `|` when the union breaks.
  - A comment between a class or interface heading and its `{` moves into the
    body, and a comment before `extends` or `implements` stays before the keyword
    and breaks the heading. A comment in the heading of a decorated class follows
    the last decorator.

- [#391](https://github.com/tsrx-org/tsrx/pull/391)
  [`b932928`](https://github.com/tsrx-org/tsrx/commit/b93292872bfa355a4a1adec58de1be5c8890d9e5)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Comments stay where they were
  written, and print the way Prettier prints them.

  - A comment in the condition of an `if`, `else if`, `while`, `do…while`,
    `switch`, `@if`, or `@switch` stays inside the parentheses, so a JSDoc cast
    keeps its meaning and `@if` formats the same on every pass. A comment after
    the `)` of an unbraced `if` or loop body stays in the body.
  - A body without braces moves to its own indented line when the statement
    doesn't fit or a comment starts it, and a comment around an empty body's `;`
    stays on its side of it. A comment before `else` stays before it.
  - Comments are no longer deleted after the name of a function, class, enum, enum
    member, interface, or type alias, in empty parameter or argument parentheses,
    between a function's parameters and its body, or before an arrow's `=>`. A
    comment in a function body no longer moves into the parameter list.
  - A comment after a stray `;` in a class body, in a JSX attribute, after a JSX
    tag name, or after a tag's last attribute stays there, and a comment in an
    attribute no longer sends the comments of the children to the closing tag.
  - Block comments that share a line stay on it, every comment after a statement
    on its line stays there, and a comment between a statement and its `;` prints
    after the `;`. A switch with no cases keeps its comments inside its braces.
  - A multi-line block comment whose lines start with `*` takes the indentation of
    where it prints; any other block comment prints as written.
  - `yield` keeps the parentheses around an argument that starts with a comment
    ending its line, so the formatter no longer changes the yielded value.

- [#491](https://github.com/tsrx-org/tsrx/pull/491)
  [`b4ea5ca`](https://github.com/tsrx-org/tsrx/commit/b4ea5ca80ca4d258d808840c514e4afd898bab71)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter now lays out
  conditional type chains, parentheses around `prettier-ignore` nodes, and
  comments in type lists like Prettier:

  - A chain of nested conditional types breaks as one group, like a chain of
    ternaries: when the outer conditional breaks, every conditional in its
    branches breaks too, and a conditional used as the check or extends type
    breaks inside its parentheses.
  - A node kept by `prettier-ignore` prints in the parentheses it needs where it
    is, not the ones it was written with: `foo(/* prettier-ignore */ (a  +  b))`
    prints as `foo(/* prettier-ignore */ a  +  b)`, while `(a,  b)` as an argument
    keeps them.
  - An own-line `prettier-ignore` comment before a union written in parentheses
    keeps only the union's first member as written, as it does for a union without
    parentheses.
  - A comment after a comma in type arguments, type parameters, or a tuple type
    stays after the comma: `Foo<A, /* note */ B>` no longer prints as
    `Foo<A /* note */, B>`.

- [#487](https://github.com/tsrx-org/tsrx/pull/487)
  [`d77c039`](https://github.com/tsrx-org/tsrx/commit/d77c03906426810ba44dbe473d74d6cd474be716)
  Thanks [@leonidaz](https://github.com/leonidaz)! - An element or fragment with a
  comment that breaks the line now prints the comment inside its own parentheses,
  like Prettier. A `return`, `throw`, `yield`, or `await` whose element starts
  with a line comment, or a block comment that ends its line or spans lines, keeps
  its parentheses instead of ending at the comment and returning `undefined`. The
  same element after `=`, `=>`, `:`, `export default`, or an operator prints as
  `(`, the comment and the element, `)`, and a trailing comment inside those
  parentheses stays there.

- [#470](https://github.com/tsrx-org/tsrx/pull/470)
  [`62ed470`](https://github.com/tsrx-org/tsrx/commit/62ed4705ba54a471d684ec8c5a6be400a5f38448)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Code embedded in template
  literals now formats like Prettier when `embeddedLanguageFormatting` is `"auto"`
  (the default).

  - CSS in styled-components templates (`styled.button`, `styled(Link)`,
    `styled.a.attrs(…)`, `css`), styled-jsx (``<style jsx>{`…`}</style>``,
    `css.global`, `css.resolve`), a JSX ``css={`…`}`` prop, and Angular component
    `styles` is formatted with Prettier's SCSS printer, with every `${…}` kept in
    place. That includes a `css` template in a TSRX template attribute or `@{ }`
    code block, which now indents like the equivalent TSX.
  - GraphQL in `gql`, `graphql`, and `/* GraphQL */` templates, HTML in `html` and
    `/* HTML */` templates and Angular component `template`s, and Markdown in
    `markdown` and `md` templates are formatted with Prettier's parsers for them,
    which `prettier/standalone` users must load to get this formatting.
  - Like Prettier, a template whose code doesn't parse, one kept by
    `prettier-ignore`, and every template with `embeddedLanguageFormatting: "off"`
    stay as written, and a lone embedded template argument or arrow body stays on
    the line of the call or arrow.

- [#283](https://github.com/tsrx-org/tsrx/pull/283)
  [`4cb3595`](https://github.com/tsrx-org/tsrx/commit/4cb3595928f828404315eae60324be3e80c0013b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter no longer
  changes what code does when a loop or `if` has an empty body, or when a comment
  starts a returned value, and it lays out assigned values the way Prettier does:

  - An empty statement body keeps its `;`. `if (a);` followed by `count++;` used
    to print as `if (a)` followed by `count++;`, which made `count++` the body.
    The same applied to `while`, `for`, `for…in`, `for…of`, `do`, and `else`. A
    `do` loop whose body is not a block now prints `while` on its own line, as
    Prettier does.
  - A short conditional initializer stays on the `=` line:
    `const g = a || b ? c : d;` and `const x = a ? (b ? c : d) : e;` no longer
    break after the `=`. Longer ones follow Prettier: a binary or logical test
    breaks after the `=`, and any other test stays on the `=` line while the
    branches break.
  - A comment that starts a variable initializer, assignment, class field, or
    object property value no longer pushes the value to column zero. An own-line
    comment prints below the operator with the value indented under it, and a
    comment right after the operator stays on that line.
  - `return` and `throw` keep their argument when a comment inside the argument's
    leading parentheses ends its line, as in `return (` + `// note` + `a || b` +
    `)();` on separate lines, or when two block comments lead the argument, as in
    `return /* a */ /* b */ x;`. Both used to print a line break right after
    `return`, which returned `undefined`.
  - A JSDoc type cast keeps its parentheses when `return`, `throw`, or a
    superclass puts parentheses around it. `return (` + `// note` +
    `/** @type {Entry} */ (node)` + `);` used to lose the cast's parentheses,
    leaving a plain comment before `node`.

- [#387](https://github.com/tsrx-org/tsrx/pull/387)
  [`f0db679`](https://github.com/tsrx-org/tsrx/commit/f0db6790949d9e106b412fec09e2d8caf13b53b7)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Binary, logical, conditional,
  sequence and template literal expressions, and chains of method calls, now break
  the way Prettier breaks them.

  A chain of operators with the same precedence (`a && b && c`, `a + b + c`)
  breaks before every operand, where it used to keep the first operands together
  and break only before the last one. The operands after the first line up with it
  in an arrow body, a variable initializer, an `if`, `while` or `switch`
  condition, a `return` or `throw` argument, and a `Boolean(…)` argument. Under a
  unary operator, as a member object, or as a callee, a broken expression breaks
  after its `(`. A logical operand of a different logical operator gets
  parentheses: `(a && b) || c`. A broken binary or logical `return` or `throw`
  argument prints in parentheses with its operands on their own lines.

  A long `while` or `do … while` condition moves onto its own lines like an `if`
  condition, and a negated logical condition (`!(a && b)`) stays on the keyword
  line in both.

  A sequence expression breaks after its commas. A nested conditional prints as
  one group, so a short `a ? b : c ? d : e` stays on one line after `return`,
  `throw` and `export default`. A nested conditional consequent gets parentheses
  only on one line, and a nested alternate none, as in Prettier.

  An expression inside `${…}` that is written on one line stays on one line, so a
  template literal no longer changes on a second pass.

  A call on a member lookup prints as a member chain: one that doesn't fit, or
  that has more than two calls with function or other non-trivial arguments, puts
  each `.name(…)` on its own line, keeping `this`, a factory like
  `Object.keys(…)`, or a short identifier that starts a statement on the first
  line. A long chain of property lookups breaks before its last lookup, and a
  unary operand with comments prints in parentheses of its own.

- [#258](https://github.com/tsrx-org/tsrx/pull/258)
  [`e1c068d`](https://github.com/tsrx-org/tsrx/commit/e1c068d088b613796a4f6b3b3d761103c1061086)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter now decides
  parentheses the way Prettier does, so it no longer drops the ones that change
  what code means:

  - A logical, binary, conditional, `await`, `yield`, unary, arrow or class
    operand that is called, constructed, tagged, accessed, or followed by `!`
    keeps its parentheses. `(primary || fallback)()` used to become
    `primary || fallback()`, and `(await load())()` used to become
    `await load()()`.
  - `(yield value) + 1` and `(await value) ** 2` keep their parentheses.
  - Parentheses that end an optional chain stay: `(a?.b)()`, `new (a?.b)()`,
    ``(a?.b)`x` ``, `(a?.b)!.c`, and `(a?.b)<T>()`.
  - `a || (() => 1)` and `- -a` no longer print as `a || () => 1` and `--a`.
  - Parentheses TypeScript needs stay even where Prettier drops them:
    `class A extends ({}).Base {}`, `(make<T>)!`, and `(make<T>)<U>()`.

  Formatting existing files changes their output in two ways. Parentheses that do
  nothing are removed (`const x = (a);` becomes `const x = a;`), except around
  JSDoc type casts such as `/** @type {T} */ (value)`. And the readability
  parentheses Prettier adds now appear too, for example `(x + y) as string`,
  `(a * b) / c`, `{...(a && b)}`, `f((a = 1))`, and
  `class A extends (new Base()) {}`.

- [#277](https://github.com/tsrx-org/tsrx/pull/277)
  [`cf14836`](https://github.com/tsrx-org/tsrx/commit/cf14836fb0983c713d2e8d5a0f706238f5ce35cf)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter no longer
  changes values when it reprints arrays, JSX attributes, and strings:

  - Trailing array holes keep their comma. `[1,,]` used to become `[1, ]`, which
    has length 1 instead of 2, and `const [,] = values()` used to become
    `const [] = values()`, which skips an iterator step. They now print as
    `[1, ,]` and `const [,] = values()` with any `trailingComma` setting.
  - JSX attribute strings keep their entities and stay valid.
    `title="Say &quot;hello&quot;"` and `title={'Say "hello"'}` used to print as
    `title="Say "hello""`, which no longer compiles. They now print as
    `title='Say "hello"'`, and the quote that needs fewer entities is chosen, as
    in Prettier. A string container such as `title={"hello"}` still becomes
    `title="hello"`, but it keeps its braces when the string uses escapes,
    contains `&`, or contains both quote characters. Before, `title={'&amp;'}`
    became `title="&amp;"`, which changes the value to `&`.
  - String literals keep the escapes the author wrote, and only their quotes
    change. An escaped lone surrogate such as `'\ud800'` used to be written as a
    raw character, which becomes U+FFFD when the file is saved as UTF-8. This
    could merge object keys that were different. Other escapes such as `'\x1b'`,
    `'é'`, and `'\0'` also stay as they were written instead of becoming raw
    characters.

- [#438](https://github.com/tsrx-org/tsrx/pull/438)
  [`0c33754`](https://github.com/tsrx-org/tsrx/commit/0c33754e4e32d92302c11fb6a45f056f67f8e0d4)
  Thanks [@leonidaz](https://github.com/leonidaz)! - `prettier-ignore` comments
  and multi-line template literals now format like Prettier.

  - Any `prettier-ignore` comment attached to a node keeps it as written: one that
    trails a statement or member on its line (`foo(  a ); // prettier-ignore`),
    one followed by another comment (`// prettier-ignore` then
    `/* #__PURE__ */ bar(  1 )`), and one inside an empty body.
  - An ignored statement's `;` follows the `semi` option like Prettier's, a
    comment before that `;` no longer prints twice, an ignored node over several
    lines no longer breaks the list around it, and an exported class keeps the
    decorators written before `export`.
  - Like Prettier, a `prettier-ignore` comment on its own line between union
    members keeps the member after it as written and stays before its `|`. The
    parser marks that member (`metadata.prettierIgnore`) and the comment
    (`unignore`), so the member before the comment is still formatted.
  - A template literal over several lines breaks the call arguments, array,
    object, or condition around it, one item per line. A lone template argument
    that starts on the call's line stays there, except in a member chain.

- [#322](https://github.com/tsrx-org/tsrx/pull/322)
  [`48f971f`](https://github.com/tsrx-org/tsrx/commit/48f971f5e84676b9eecaec3716745b1b0da00ad1)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter no longer
  deletes labeled statements. A label and the loop or block it labels, such as
  `outer: for (…) { … continue outer; }` or `block: { break block; }`, used to
  print as a `/* Unknown: LabeledStatement */` comment. The output then either
  failed to compile, because a `break` or `continue` still named the label, or ran
  without the loop. Labeled statements now print the way Prettier prints them:

  - An empty body prints as `label:;`, and an empty labeled block prints as
    `label: {` followed by `}` on the next line.
  - A comment between the label and its body moves above the label when it is on
    its own line or ends its line, so `outer: // note` followed by a loop prints
    `// note` and then `outer: for …`. A block comment that shares its line with
    the label and the body stays where it is.
  - A `// prettier-ignore` right after the label keeps the whole labeled
    statement's source.

- [#345](https://github.com/tsrx-org/tsrx/pull/345)
  [`dbe1851`](https://github.com/tsrx-org/tsrx/commit/dbe18512a4e41a2535dd605ebcea1a5188c8ee5e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Import and export specifier
  lists now format the way Prettier formats them. An export list that doesn't fit
  breaks one specifier per line with a trailing comma, like an import list, and
  follows `bracketSpacing`. A single named import stays on the line
  (`import { a } from "…"` no longer breaks into three lines when the module path
  is long). An alias that repeats the name (`a as a`) is kept.

  An import with empty braces keeps them: `import {} from "mod"` used to print as
  `import "mod"`, and `import type {} from "mod"` as `import type "mod"`, which
  isn't valid TypeScript.

  Comments inside imports and exports are no longer deleted. A comment on a
  specifier, an alias, a default or namespace import, a namespace re-export, the
  module source, or an import attribute stays where it was written, and a line
  comment in a specifier list keeps the list broken. The parser now attaches a
  comment after the last specifier, before `}` or `from`, to that specifier, so
  the formatter prints it inside the braces.

  A block comment between a list element and the comma after it now stays with
  that element in arrays, call and `new` arguments, objects, parameters, object
  patterns, enums, and specifier lists, as in Prettier. `[a /* c */, b]` used to
  format as `[a, /* c */ b]`, which moved the comment onto the next element, and a
  list written across lines changed again on the second pass. A comment after the
  comma still leads the next element.

- [#327](https://github.com/tsrx-org/tsrx/pull/327)
  [`16e6428`](https://github.com/tsrx-org/tsrx/commit/16e64288aa14dc006c5aedc2b0e3a444291390f3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The arguments of a `new`
  expression now break like a call's. A long `new Foo(a, b, c)` used to stay on
  one line however far past the print width it went; it now prints one argument
  per line, and a last object argument or a lone callback expands in place as it
  does in a call. An optional chain passed to `new` (`new Client(options?.url)`)
  no longer gets wrapped in parentheses.

  A last object or array argument now also expands in place when it has an `as` or
  `satisfies` cast, as in Prettier: `report({ ... } as Entry)` breaks inside the
  braces instead of moving the argument onto its own line.

  `trailingComma: "es5"` now follows Prettier: it leaves out the comma after the
  last call argument and the last function parameter, which ES5 can't parse, and
  keeps it in objects, arrays, imports, and type parameter lists. It used to print
  a comma after arguments and parameters too. `trailingComma: "all"` and `"none"`
  are unchanged.

- [#413](https://github.com/tsrx-org/tsrx/pull/413)
  [`75944c9`](https://github.com/tsrx-org/tsrx/commit/75944c9e8903bd2cee8ac54ac1f22a93fc688799)
  Thanks [@leonidaz](https://github.com/leonidaz)! - String literals now pick
  their quotes the way Prettier does. A string keeps the configured quote unless
  it contains more of that quote than of the other one, so `"say \"hi\""` formats
  as `'say "hi"'`, and only the chosen quote is escaped. A string whose quote
  doesn't change keeps its escapes as written. Directives still keep their text
  exactly.

  The `extends` and `implements` clauses of a class, and the `extends` clause of
  an interface, now break like Prettier's. When the heading doesn't fit, each
  clause starts its own indented line and a class body's `{` moves to its own
  line. When a clause's types don't fit either, they go one per line under the
  keyword. When an assigned class expression (`x = class extends … {}`) doesn't
  fit, its superclass moves into parentheses.

  Prettier's readability parentheses around types are now added: a function type
  that is an arrow function's return type (`(): (() => void) => …`), `typeof` in
  an array or indexed access type (`(typeof a)[]`), a type operator inside another
  (`keyof (keyof T)`), a union in a rest type, and a conditional type used as a
  type parameter constraint. Parentheses written in the source are kept as before.

- [#290](https://github.com/tsrx-org/tsrx/pull/290)
  [`1b7ec4b`](https://github.com/tsrx-org/tsrx/commit/1b7ec4b45e55d8960b89e2610ddff7094a99d9a3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter no longer
  changes what code means in three more places:

  - With `semi: false`, a statement that starts with `(`, `[`, `` ` ``, `/`, `+`,
    `-` or `<` now starts with `;`, as in Prettier. Before, the separator was
    dropped: `const value = 1` followed by `(() => {})()` printed as a call of
    `1`, and array, regex, and template-literal statements continued the line
    before them. The `;` goes after the statement's comments but before a JSDoc
    type cast (`;/** @type {T} */ (value).run()`), and a statement kept verbatim
    by `prettier-ignore` gets one too.
  - Tagged templates keep their type arguments. ``sql<Row>`select 1` `` used to
    print as ``sql`select 1` ``, so TypeScript inferred the type instead.
  - Directives are printed exactly as written, and only their quotes change, as in
    Prettier. An empty `"";` directive no longer gets parentheses. Before, the
    parentheses ended the directive prologue, so a `"use strict"` after it stopped
    applying.

  Statement lists also drop empty statements, as Prettier does. A stray `;` used
  to print as a blank line, and a file that started with one started with a blank
  line. Blank lines before a statement that starts with `;` are kept on every
  pass.

- [#333](https://github.com/tsrx-org/tsrx/pull/333)
  [`f080207`](https://github.com/tsrx-org/tsrx/commit/f080207f5e7ae86e94ccd01ff14b052ef87cf7ad)
  Thanks [@leonidaz](https://github.com/leonidaz)! - A line that holds only a `;`
  no longer turns into a blank line. The formatter drops the empty statement, but
  it counted the line as blank, so `a();`, `;`, `b();` printed a blank line
  between `a();` and `b();`. Like Prettier, the formatter now keeps a blank line
  only when the line right after a statement or leading comment, or right before a
  trailing comment, is empty in the source. This covers statement lists, class
  bodies, `@{ … }` code blocks, and the comments around them. A comment after the
  `;`, as in `a();` then `; // note`, stays on the line of `a();`. A comment after
  a `switch` case keeps at most one blank line before it.

- [#308](https://github.com/tsrx-org/tsrx/pull/308)
  [`68d5218`](https://github.com/tsrx-org/tsrx/commit/68d5218d154c3090fe5b40dec5c254db0a780efe)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter keeps every
  JSDoc type cast when casts are stacked or their parentheses start with a
  comment:

  - `/** @type {Entry} */ (/** @type {unknown} */ (node))`, the usual way to cast
    through `unknown`, used to lose its outer parentheses and print as
    `/** @type {Entry} */ /** @type {unknown} */ (node)`, often with a line break
    after the first comment. Without its parentheses the outer comment is a plain
    comment, so a JavaScript checker saw `node` cast to `unknown` only. Each cast
    now keeps its own pair of parentheses, as Prettier prints them, and `return`
    no longer wraps such a cast in parentheses on separate lines.
  - A cast whose parentheses hold a comment or an inner cast before the node, such
    as `/** @type {A} */ (/* note */ node.y)` or
    `/** @type {A} */ (/** @type {B} */ (node).y).z`, used to lose its parentheses
    too, and now keeps them.
  - A comment between a call's callee and its argument list, as in
    `foo /** @type {A} */ ((node))`, no longer becomes a cast of the argument.

- [#238](https://github.com/tsrx-org/tsrx/pull/238)
  [`270fddc`](https://github.com/tsrx-org/tsrx/commit/270fddc0358d0c9a969d95fd41cc5efed74e9d86)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter no longer drops
  the parentheses a superclass expression needs. Before,
  `class Derived extends (Base || Object) {}` was formatted to
  `class Derived extends Base || Object {}`, which no longer compiles. The same
  happened with `&&`, `??`, binary operators, assignments, arrow functions,
  `as`/`satisfies` casts, unary and update expressions, `await`, `yield`, and
  decorated class expressions.

- [#459](https://github.com/tsrx-org/tsrx/pull/459)
  [`9fdebc1`](https://github.com/tsrx-org/tsrx/commit/9fdebc11b133bcf9c7fa20c484cc19eb9d8054ae)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Template children now lay out
  the way Prettier lays out the same JSX in a TSX file. Text and the children next
  to it fill their lines, a child that touches text with no whitespace
  (`</code>.`) stays against it, and each child gets a line of its own only when
  there's no text. An element breaks its children onto their own lines when it has
  more than one attribute, a child element, more than one `{…}` child, or an
  opening tag that breaks, and otherwise stays on one line when it fits. A
  multi-line element after `return`, `=`, `=>`, or `&&` prints between
  parentheses, and so does a template value there (`@if`, `@for`, `@switch`,
  `@try`, or a `@{ … }` value, but not a function's `@{ … }` body). A `{…}` child
  that starts with a comment breaks inside its braces. The opening tag follows
  Prettier too: a lone string attribute never breaks the tag, and a blank line
  between attributes stays.

  The formatter also keeps every significant space between template children. A
  space between two children, or between a child and a tag, renders, so it no
  longer becomes a line break, which dropped it and changed the rendered text. A
  space prints as `{" "}` where a line breaks, and `{" "}` itself is treated as a
  plain space.

  A non-breaking space (U+00A0) in template text is text, as in JSX, so the
  formatter no longer collapses it into a plain space or drops it.

  A `<script>` body that doesn't parse is no longer given extra blank lines on
  every pass. Like Prettier's HTML printer, the formatter keeps its lines and
  their relative indentation, and indents them under the element.

  A JSX attribute value in `{…}` that doesn't fit now breaks onto its own lines
  inside the braces, like Prettier, instead of staying attached to `={` and `}`
  with its continuation lines at the attribute's column. Arrays, objects,
  functions, calls, and templates still hug the braces.

  A JSX attribute value written as an element or fragment without braces
  (`prop=<Bar />`) is no longer deleted.

- [#451](https://github.com/tsrx-org/tsrx/pull/451)
  [`a83efb4`](https://github.com/tsrx-org/tsrx/commit/a83efb4e89267c406e530b4f1dcc21175becc952)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The formatter now handles
  type parentheses, element operands, and multi-line strings like Prettier:

  - Parentheses written around a type are dropped unless the type needs them:
    `type A = (B | C)` prints as `type A = B | C`, while `(A | B)[]` keeps them.
    The type is laid out as if the parentheses weren't there, and a conditional
    type nested in another's true type gets parentheses only on one line.
  - An element or fragment used as the operand of `await`, a unary operator, an
    `as`/`satisfies` cast, a spread, a template literal, or a class property value
    is parenthesized: `await (<div />)`, `!(<div />)`, `(<b />) as T`,
    `[...(<b />)]`. Template elements, `@{ }` code blocks, and `<style>` blocks in
    a template stay bare.
  - A string literal that continues onto the next line with a backslash breaks the
    code around it: an assignment breaks after its `=`, and a call breaks its
    arguments.

- [#411](https://github.com/tsrx-org/tsrx/pull/411)
  [`6c390ca`](https://github.com/tsrx-org/tsrx/commit/6c390ca482a8e8dc1dc57c98585b8838039cc84b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Union and intersection types,
  JSDoc-cast values, and parenthesized `await` and `as` expressions now break like
  Prettier's.

  - A union that doesn't fit moves to its own indented lines, one member per line
    after a leading `|`, in type annotations, parameters, return types, class
    fields, and interface members. Before, the first `|` stayed after the colon
    and the other members started at the enclosing indentation. Inside type
    arguments, tuples, and conditional type branches, the union breaks in place, a
    parenthesized union breaks inside its parentheses, and a comment before a
    union moves with it. A union cast with `as` or `satisfies` moves below the
    operator.
  - An intersection that doesn't fit breaks after each `&`. An object type stays
    on the line of its `&` and breaks inside its braces.
  - A value in a JSDoc cast (`/** @type {T} */ (a && b)`) stays on the `=` line
    and breaks inside the cast's parentheses, instead of moving below the `=` like
    an uncast binary expression.
  - An `await`, `as`, or `satisfies` expression that is called or accessed
    (`(await load()).value`) and doesn't fit moves onto its own line inside its
    parentheses, instead of breaking inside the call with the parentheses hugging
    it.

- Updated dependencies
  [[`dcc53cb`](https://github.com/tsrx-org/tsrx/commit/dcc53cba3da00d5f9c155ae48c11cc89764b8333),
  [`bc68cb9`](https://github.com/tsrx-org/tsrx/commit/bc68cb947f616fb83c45f35977156d9a51b6cba7),
  [`36e131a`](https://github.com/tsrx-org/tsrx/commit/36e131ab416f96647a6b2fbe8b6c2dcdc7a39f6c),
  [`ce6bd8d`](https://github.com/tsrx-org/tsrx/commit/ce6bd8dae8693096f344c5b0b9bfa9abe66cdcdf),
  [`baaad3d`](https://github.com/tsrx-org/tsrx/commit/baaad3db8a5ec9add8c584351c2d2040bdee6f49),
  [`e927446`](https://github.com/tsrx-org/tsrx/commit/e9274468033a347f4b54b4c5b0a37e725f242da6),
  [`68d5218`](https://github.com/tsrx-org/tsrx/commit/68d5218d154c3090fe5b40dec5c254db0a780efe),
  [`3b3e128`](https://github.com/tsrx-org/tsrx/commit/3b3e12800e419cadd5e59a9738d724d14e0bd5ee),
  [`b30a4ed`](https://github.com/tsrx-org/tsrx/commit/b30a4ed8769958b86fda39d1492a35b4a229d363),
  [`bff5325`](https://github.com/tsrx-org/tsrx/commit/bff53256b05142b033d7e1753862e518901bc15f),
  [`a7246b9`](https://github.com/tsrx-org/tsrx/commit/a7246b96d409708f3dedcab75f0dc045240e29c8),
  [`24f0184`](https://github.com/tsrx-org/tsrx/commit/24f018462d33856dae1f0452e1432a8a5a535a55),
  [`cb59a43`](https://github.com/tsrx-org/tsrx/commit/cb59a4378cf2403eef1b895343f92648e3112f3b),
  [`b0cb8dd`](https://github.com/tsrx-org/tsrx/commit/b0cb8ddb72bdd2804ae7aad06bb6cc2e83fd2bec),
  [`e404adf`](https://github.com/tsrx-org/tsrx/commit/e404adfa3bd3961092d593d01a20ea7edbe6bd72),
  [`3e09ec2`](https://github.com/tsrx-org/tsrx/commit/3e09ec26a6783ddc8d3b19bdf38bed7c27249a08),
  [`c491400`](https://github.com/tsrx-org/tsrx/commit/c49140047c104cb0e46a3e6736e3fb275753548f),
  [`d734bfa`](https://github.com/tsrx-org/tsrx/commit/d734bfa8178bda5708b171a32917913b5f56f023),
  [`b932928`](https://github.com/tsrx-org/tsrx/commit/b93292872bfa355a4a1adec58de1be5c8890d9e5),
  [`b4ea5ca`](https://github.com/tsrx-org/tsrx/commit/b4ea5ca80ca4d258d808840c514e4afd898bab71),
  [`0c33754`](https://github.com/tsrx-org/tsrx/commit/0c33754e4e32d92302c11fb6a45f056f67f8e0d4),
  [`dbe1851`](https://github.com/tsrx-org/tsrx/commit/dbe18512a4e41a2535dd605ebcea1a5188c8ee5e),
  [`62ef14a`](https://github.com/tsrx-org/tsrx/commit/62ef14a7cbf2a2984849889f52e59d17babd4d2d),
  [`3d9fd90`](https://github.com/tsrx-org/tsrx/commit/3d9fd90d3e052eba3a468101e7497db21fc2e3e7)]:
  - @tsrx/core@0.4.0

## 0.4.11

### Patch Changes

- Updated dependencies
  [[`ca86115`](https://github.com/tsrx-org/tsrx/commit/ca86115f91e9aec052bff27809b7439fd6fa7dbd),
  [`06a9c5c`](https://github.com/tsrx-org/tsrx/commit/06a9c5c699961c7ac1def5196229cc65704f358d)]:
  - @tsrx/core@0.3.3

## 0.4.10

### Patch Changes

- [#214](https://github.com/tsrx-org/tsrx/pull/214)
  [`e34902a`](https://github.com/tsrx-org/tsrx/commit/e34902aee375fc1abb2e55344e8d50413b499f9a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep `static` and the
  trailing `;` on class index signatures (`static [key: string]: number;`) when
  formatting TSRX files. Previously `static` was dropped, which moved the
  signature from the class to its instances, and the missing `;` ran the signature
  into the next member on the same line, leaving code that no longer parsed.

- [#214](https://github.com/tsrx-org/tsrx/pull/214)
  [`e34902a`](https://github.com/tsrx-org/tsrx/commit/e34902aee375fc1abb2e55344e8d50413b499f9a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep class members apart when
  formatting TSRX files with `semi: false`. A short class no longer collapses onto
  one line when a field, index signature, or bodiless method is followed by
  another member, so `class A { x = 1; y = 2 }` no longer becomes the invalid
  `class A { x = 1 y = 2 }`. A field also keeps its `;` when the next member would
  otherwise continue it: before a computed member, an index signature, a generator
  method, or a member named `in` or `instanceof`, and after a bare `static`,
  `get`, or `set` field. Previously `x = a;` followed by `[k] = 1;` came back as
  `x = a` / `[k] = 1`, which reads as `x = a[k] = 1`.
- Updated dependencies
  [[`c426225`](https://github.com/tsrx-org/tsrx/commit/c42622548a877bc5a1d2741c96534447679f2ae5)]:
  - @tsrx/core@0.3.2

## 0.4.9

### Patch Changes

- Updated dependencies
  [[`b12105e`](https://github.com/tsrx-org/tsrx/commit/b12105e60a077559e55f59940cb25c0dd73eda8a)]:
  - @tsrx/core@0.3.1

## 0.4.8

### Patch Changes

- [#180](https://github.com/tsrx-org/tsrx/pull/180)
  [`bbfe88e`](https://github.com/tsrx-org/tsrx/commit/bbfe88e058bc6eefc9c9f08acf1df61e20d44170)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep dotted namespace names
  (`namespace A.B { … }`, `declare namespace A.B.C`) when formatting and compiling
  TSRX files. Prettier printed the keyword again for each name part
  (`namespace A namespace B { … }`), which no longer parses, and the compilers
  emitted `namespace Anamespace B`. Shorthand ambient modules
  (`declare module 'name';`) also keep their semicolon when formatted and no
  longer crash the compilers.

- [#205](https://github.com/tsrx-org/tsrx/pull/205)
  [`dbf6d93`](https://github.com/tsrx-org/tsrx/commit/dbf6d932f9e24f1fbdf8eba80ace59eec4d9c0e0)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep the `!` on class fields
  with a definite-assignment assertion (`value!: string;`) when formatting TSRX
  files. Previously the marker was dropped, so strict type checking reported the
  field as never assigned (TS2564).

- [#187](https://github.com/tsrx-org/tsrx/pull/187)
  [`a894936`](https://github.com/tsrx-org/tsrx/commit/a89493640d38aaa4c7098475c2f48d1d98e8814e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep export clauses intact
  when formatting TSRX files. `export {};` was printed as a bare `export`, which
  failed to parse at the end of a file and otherwise exported the next
  declaration. Empty re-exports (`export {} from "x";`) now keep their source,
  `export * from` and `export * as ns from` no longer become an `Unknown:`
  comment, re-exports keep their import attributes (`with { type: "json" }`), and
  string module export names such as `export { "a-b" as ab }` are no longer
  printed as `undefined`.

- [#172](https://github.com/tsrx-org/tsrx/pull/172)
  [`036be30`](https://github.com/tsrx-org/tsrx/commit/036be30f2f688a2da4caf1cd3c66fa4cd034d783)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep TypeScript import
  aliases (`import Alias = Foo.Bar;`, `import fs = require("fs");`,
  `export import`), export assignments (`export = value;`), and
  `export as namespace` declarations when formatting TSRX files. Previously each
  was replaced with an `Unknown:` comment, which removed a runtime binding from
  otherwise working modules.

- [#191](https://github.com/tsrx-org/tsrx/pull/191)
  [`3a42f82`](https://github.com/tsrx-org/tsrx/commit/3a42f828ee557a9a54e5c39e402868a948ccf437)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep the `?` on optional
  class methods (`onMount?(): void;`) when formatting TSRX files. Previously the
  marker was dropped, which made the method required and broke type checking for
  objects that leave it out.

- [#162](https://github.com/tsrx-org/tsrx/pull/162)
  [`d808849`](https://github.com/tsrx-org/tsrx/commit/d8088497e444c5b2753da6df0d841863f812e8c1)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep type arguments on
  `typeof` type queries (`typeof identity<string>`) and `import()` types, print
  polymorphic `this` types instead of an `Unknown: TSThisType` comment, and keep
  superclass type arguments and `implements` clauses on classes when formatting
  TSRX files.
- Updated dependencies
  [[`3d6fa8c`](https://github.com/tsrx-org/tsrx/commit/3d6fa8cadecf5c550231101a899960e53796483f),
  [`5272aec`](https://github.com/tsrx-org/tsrx/commit/5272aece1c9f0cf2b07cc0f80607b2e8a470b433),
  [`f1a21f6`](https://github.com/tsrx-org/tsrx/commit/f1a21f65557a19d5069f8985dee887ca079e5c4e),
  [`61fc4d6`](https://github.com/tsrx-org/tsrx/commit/61fc4d69cc3807ca9ca423a128c0e7854d1bb36b),
  [`ae4131c`](https://github.com/tsrx-org/tsrx/commit/ae4131c5054e77b4bb1c9ac020c1c827de6ddc5c),
  [`fb52feb`](https://github.com/tsrx-org/tsrx/commit/fb52febb0661dd111e15d55b918236125ab65385),
  [`bbfe88e`](https://github.com/tsrx-org/tsrx/commit/bbfe88e058bc6eefc9c9f08acf1df61e20d44170),
  [`9e25e90`](https://github.com/tsrx-org/tsrx/commit/9e25e90a34724b1b89b7a7735dee737d91bfd0c9),
  [`3bbc283`](https://github.com/tsrx-org/tsrx/commit/3bbc283debdd6e34d598e127259dff27ee154998),
  [`f8bb16d`](https://github.com/tsrx-org/tsrx/commit/f8bb16dfe59309aa4fe19e10e2412c132d29f0d9),
  [`676d943`](https://github.com/tsrx-org/tsrx/commit/676d94395c6561d3f2f7febad1c42fb40b7b0221),
  [`8916c70`](https://github.com/tsrx-org/tsrx/commit/8916c7091156023e716c0d75f0be4a8465c6d5c4),
  [`73c956c`](https://github.com/tsrx-org/tsrx/commit/73c956cf9ea739e948ca2498dcc85fdd2b5954c5),
  [`69b5a33`](https://github.com/tsrx-org/tsrx/commit/69b5a3359edc09ec90b16a721f2f00909f3e4f21),
  [`4cf5823`](https://github.com/tsrx-org/tsrx/commit/4cf5823525daaf683b80a40037d0b7c3c2538b91),
  [`3a13af2`](https://github.com/tsrx-org/tsrx/commit/3a13af2550939c9615048e1b95f6c77ba6dca6d9),
  [`c37eb95`](https://github.com/tsrx-org/tsrx/commit/c37eb95572ec79a369300f4fa69e3a71d76b2703),
  [`3372724`](https://github.com/tsrx-org/tsrx/commit/3372724784db8b8de9ff918b3a048279a587f43d),
  [`6490e51`](https://github.com/tsrx-org/tsrx/commit/6490e519634a5697310b073495033ecbca05e457)]:
  - @tsrx/core@0.3.0

## 0.4.7

### Patch Changes

- [#139](https://github.com/tsrx-org/tsrx/pull/139)
  [`8a8dd29`](https://github.com/tsrx-org/tsrx/commit/8a8dd292ff7f10700e69c5dba21111b5d9593c11)
  Thanks [@crutchcorn](https://github.com/crutchcorn)! - Preserve generic type
  parameters on function and constructor types, and keep `const`, `in`, and `out`
  type parameter modifiers when formatting TSRX files.

## 0.4.6

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.2.4

## 0.4.5

### Patch Changes

- Updated dependencies
  [[`ba0be2d`](https://github.com/tsrx-org/tsrx/commit/ba0be2dd06c7b707912a067c20e276c4428a905b)]:
  - @tsrx/core@0.2.3

## 0.4.4

No changes in this release.

## 0.4.3

### Patch Changes

- Updated dependencies
  [[`2d053f4`](https://github.com/tsrx-org/tsrx/commit/2d053f421f09c5c4936d8866bbeb44b924411dbb)]:
  - @tsrx/core@0.2.2

## 0.4.2

### Patch Changes

- Updated dependencies
  [[`33d6093`](https://github.com/tsrx-org/tsrx/commit/33d60939c720d7d0bb8ab03790486a4c033dde96)]:
  - @tsrx/core@0.2.1

## 0.4.1

No changes in this release.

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

- Updated dependencies
  [[`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`79c1359`](https://github.com/tsrx-org/tsrx/commit/79c1359650d7e74914e818bbf179b6a41d06370c)]:
  - @tsrx/core@0.2.0

## 0.3.138

### Patch Changes

- Updated dependencies
  [[`727d17f`](https://github.com/tsrx-org/tsrx/commit/727d17f1e535f68dc5e4478920f2de7ab71a3822)]:
  - @tsrx/core@0.1.71

## 0.3.137

### Patch Changes

- [#96](https://github.com/tsrx-org/tsrx/pull/96)
  [`0415b1c`](https://github.com/tsrx-org/tsrx/commit/0415b1c446b11571f5bb6d1787a320388c54899e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep the parentheses of an
  object destructuring assignment used as a statement (`({ a } = obj);`), which
  the formatter dropped, turning the statement into a block.

## 0.3.136

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.70

## 0.3.135

### Patch Changes

- Updated dependencies
  [[`ebba2e4`](https://github.com/tsrx-org/tsrx/commit/ebba2e4a249860242b9a25bccd2c2607c623a288)]:
  - @tsrx/core@0.1.69

## 0.3.134

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.68

## 0.3.133

### Patch Changes

- Updated dependencies
  [[`5369440`](https://github.com/tsrx-org/tsrx/commit/53694402cbc21c4195c201a4e4a70d32e212a9c2)]:
  - @tsrx/core@0.1.67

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
  [[`b11381d`](https://github.com/tsrx-org/tsrx/commit/b11381dc10e71e2dae176c6477c4a79113a5bede),
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c),
  [`8f5d3f0`](https://github.com/tsrx-org/tsrx/commit/8f5d3f0ac3ddc2454a5e3051e5b3cfd1dc797022),
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c)]:
  - @tsrx/core@0.1.66

## 0.3.131

## 0.3.130

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.65

## 0.3.129

### Patch Changes

- Updated dependencies
  [[`d22e79e`](https://github.com/tsrx-org/tsrx/commit/d22e79e1142c1ce55b893c56e20451ab0401be92),
  [`c21eb24`](https://github.com/tsrx-org/tsrx/commit/c21eb242086efb49bfb39f3013d533c22cb748de),
  [`09e6adf`](https://github.com/tsrx-org/tsrx/commit/09e6adfa932838c6542b2205846536dd98cbb889),
  [`e1a610a`](https://github.com/tsrx-org/tsrx/commit/e1a610ab16aeda0b6d6d98454609273bb3edc1e8),
  [`d23290e`](https://github.com/tsrx-org/tsrx/commit/d23290e3aba3ed52e620571e26180bb8561f0fd1)]:
  - @tsrx/core@0.1.64

## 0.3.128

### Patch Changes

- Updated dependencies
  [[`decbe8f`](https://github.com/tsrx-org/tsrx/commit/decbe8fe82a1403e41a6dc020840c61aae719f13),
  [`cab7e94`](https://github.com/tsrx-org/tsrx/commit/cab7e94e000801d951b44cc1258e64d87f10e742)]:
  - @tsrx/core@0.1.63

## 0.3.127

### Patch Changes

- Updated dependencies
  [[`6c34d7d`](https://github.com/tsrx-org/tsrx/commit/6c34d7d44dc5bc12b76f0b4687357419fa9c4190)]:
  - @tsrx/core@0.1.62

## 0.3.126

### Patch Changes

- Updated dependencies
  [[`16a87b2`](https://github.com/tsrx-org/tsrx/commit/16a87b205dc75ce20aa06a1706b603bc4ebb9bcd)]:
  - @tsrx/core@0.1.61

## 0.3.124

## 0.3.123

## 0.3.122

### Patch Changes

- Updated dependencies
  [[`481d934`](https://github.com/Ripple-TS/ripple/commit/481d934aa17a275aa588d945b4c65b421076f89c)]:
  - @tsrx/core@0.1.60

## 0.3.121

### Patch Changes

- Updated dependencies
  [[`4fea7fc`](https://github.com/Ripple-TS/ripple/commit/4fea7fc9a1277abe47a5b5c67eeda2e253c9e6d5),
  [`2aa2b6f`](https://github.com/Ripple-TS/ripple/commit/2aa2b6f4beff43b61badd1fb7d11433e9e4f52b3),
  [`6d3417e`](https://github.com/Ripple-TS/ripple/commit/6d3417eb3852a9f0085b273f07079a3b12323712)]:
  - @tsrx/core@0.1.59

## 0.3.120

### Patch Changes

- Updated dependencies
  [[`10c6c3d`](https://github.com/Ripple-TS/ripple/commit/10c6c3df0f5dfccf9be34c556afee1c87c678bde)]:
  - @tsrx/core@0.1.58

## 0.3.119

### Patch Changes

- Updated dependencies
  [[`2e65731`](https://github.com/Ripple-TS/ripple/commit/2e657313feb272ef7c32510f8e2aa3de1b53ccb3)]:
  - @tsrx/core@0.1.57

## 0.3.118

### Patch Changes

- Updated dependencies
  [[`f03a5af`](https://github.com/Ripple-TS/ripple/commit/f03a5af4c455135767a959f6b45eb3ddb7fadd8f)]:
  - @tsrx/core@0.1.56

## 0.3.117

### Patch Changes

- [#1404](https://github.com/Ripple-TS/ripple/pull/1404)
  [`9b654b2`](https://github.com/Ripple-TS/ripple/commit/9b654b29339c14e79f8377491946c1419417a002)
  Thanks [@trueadm](https://github.com/trueadm)! - fix: stop dropping TypeScript
  modifiers when formatting

  Formatting silently rewrote what the source declared. `readonly` was dropped
  from interface and type-literal members, turning `readonly id: number` into a
  mutable `id: number`; `abstract` was dropped from classes and their members (and
  abstract methods gained an empty body, making them concrete); and `declare`,
  `override`, `accessor`, accessor kinds on method signatures (`get`/`set`),
  `abstract new`, `declare global` (printed as `declare module global`), computed
  keys, class static blocks, and constructor parameter properties were dropped or
  mangled the same way.

  All of these now round-trip, and `@tsrx/core`'s AST types carry the class
  modifiers the printer needs.

- [#1406](https://github.com/Ripple-TS/ripple/pull/1406)
  [`5e4b38e`](https://github.com/Ripple-TS/ripple/commit/5e4b38ec26c8268b60e3ca4319eb37f8a07b3078)
  Thanks [@trueadm](https://github.com/trueadm)! - fix: stop dropping decorators
  when formatting

  The printer had no decorator handling at all, so formatting silently deleted
  every `@decorator` in a `.tsrx` file — on class declarations, methods, fields,
  accessors, and parameters alike. Decorators have runtime effects, so this
  changed what the code did.

  All four positions now round-trip, following prettier's line breaking: class
  decorators each take their own line, class member decorators keep the lines they
  were written with (and an inline decorator too long to share the member's line
  moves to its own), and parameter decorators stay inline. Decorators on an
  exported class print above the `export` keyword, and a parameter property's
  decorators print before its modifiers. `@tsrx/core`'s AST types now carry the
  `Decorator` node the printer needs.

- [#1409](https://github.com/Ripple-TS/ripple/pull/1409)
  [`7136920`](https://github.com/Ripple-TS/ripple/commit/7136920028537f336c9404493d8c9fde80105408)
  Thanks [@leonidaz](https://github.com/leonidaz)! - fix: terminate expression
  default exports, and print anonymous default-exported functions

  `export default <expression>` is a statement and needs a `;`, but the printer
  only emitted one for the parenthesized class and function expressions handled in
  the previous fix. Every other expression form lost its terminator:
  `export default foo;` was formatted to `export default foo`.

  That is an ASI hazard, not a cosmetic difference. The following line is pulled
  into the exported expression whenever it starts with `(`, `[`, a template
  literal, `+`, `-`, or `/`, so

  ```ts
  export default foo;
  (function () {})();
  ```

  was reformatted into the single call `export default foo(function () {})()`.

  The terminator is now decided by whether the export is a declaration or an
  expression. The declaration forms — `class`, `function`, `interface`, an
  overload signature, and the decorated `export default @dec class Named {}` that
  parses as a `ClassExpression` — still end at their closing brace.

  Separately, `export default function () {}` crashed the printer. It is the one
  position where a `FunctionDeclaration` may be anonymous, and the printer read
  the name unconditionally. Anonymous default-exported functions, async functions,
  and generators now print.

  `@tsrx/core` gains `TSRXExportDefaultDeclaration`, which models the two
  TypeScript-only declaration forms the parser puts in that slot —
  `export default interface Foo {}` and `export default function foo();` — that
  estree's `ExportDefaultDeclaration` does not.

- [#1407](https://github.com/Ripple-TS/ripple/pull/1407)
  [`c8559f8`](https://github.com/Ripple-TS/ripple/commit/c8559f8d92f16988fee08e460ca70ddb334fa478)
  Thanks [@trueadm](https://github.com/trueadm)! - fix: keep parentheses around a
  parenthesized default-exported class or function expression

  `export default (class Named {})` was formatted to
  `export default class Named {}`, which is a different program. The parenthesized
  form is a class _expression_, so `Named` is bound only inside the class body;
  the paren-less form is a class _declaration_, so `Named` becomes a module-scoped
  binding that later code can reference. The same applied to
  `export default (function foo() {})`.

  The printer now consults the original source for the parens rather than the node
  type alone — a decorated `export default @dec class Named {}` also parses as a
  `ClassExpression` but is genuinely a declaration — and terminates the
  parenthesized expression export with a semicolon.

- Updated dependencies
  [[`9b654b2`](https://github.com/Ripple-TS/ripple/commit/9b654b29339c14e79f8377491946c1419417a002),
  [`5e4b38e`](https://github.com/Ripple-TS/ripple/commit/5e4b38ec26c8268b60e3ca4319eb37f8a07b3078),
  [`7136920`](https://github.com/Ripple-TS/ripple/commit/7136920028537f336c9404493d8c9fde80105408)]:
  - @tsrx/core@0.1.55

## 0.3.116

### Patch Changes

- Updated dependencies
  [[`d85f9f3`](https://github.com/Ripple-TS/ripple/commit/d85f9f3a8a4f8ed8f77ce54f87fa4387d586884c)]:
  - @tsrx/core@0.1.54

## 0.3.115

### Patch Changes

- Updated dependencies
  [[`7eaf6e8`](https://github.com/Ripple-TS/ripple/commit/7eaf6e8b21f83b73845b8bcd6bc50cc9f8886871)]:
  - @tsrx/core@0.1.53

## 0.3.114

### Patch Changes

- Updated dependencies
  [[`7ec87d9`](https://github.com/Ripple-TS/ripple/commit/7ec87d910c62e39e0dc95c80daace036cc6f041c)]:
  - @tsrx/core@0.1.52

## 0.3.113

### Patch Changes

- [#1388](https://github.com/Ripple-TS/ripple/pull/1388)
  [`22e524c`](https://github.com/Ripple-TS/ripple/commit/22e524c62cc976987ea7919dcc76aefc712160c0)
  Thanks [@leonidaz](https://github.com/leonidaz)! - fix: print bigint and numeric
  literals from their source form

  Formatting a file containing a bigint literal threw
  `TypeError: Do not know how to serialize a BigInt`, because every non-string
  literal was reprinted with `JSON.stringify(node.value)`. Literals now print from
  `raw`: bigints keep their radix (`0xffn`), and numeric literals keep their
  radix, digit separators, and exponent (`0xff`, `1_000_000`, `1e21`) instead of
  being rewritten to their decimal value.

- Updated dependencies
  [[`6404d3c`](https://github.com/Ripple-TS/ripple/commit/6404d3cc679fde2eb83ec85c9cd98b653f3f2fed),
  [`6025176`](https://github.com/Ripple-TS/ripple/commit/6025176000cafa50d924add8e9a878fe37c0c22b),
  [`7ad580e`](https://github.com/Ripple-TS/ripple/commit/7ad580efd24b338b4774add06afdcdd8876c954c),
  [`6eaa2f3`](https://github.com/Ripple-TS/ripple/commit/6eaa2f3e6cd18973d57df06eae770313dd061a1a),
  [`9ffd4ba`](https://github.com/Ripple-TS/ripple/commit/9ffd4ba3e5982acb79a02efe0379abdc14c092a1)]:
  - @tsrx/core@0.1.51

## 0.3.112

### Patch Changes

- Updated dependencies
  [[`98cc95c`](https://github.com/Ripple-TS/ripple/commit/98cc95ce2af7edcb9637ff56072bbeda5b837a30)]:
  - @tsrx/core@0.1.50

## 0.3.111

### Patch Changes

- Updated dependencies
  [[`979b230`](https://github.com/Ripple-TS/ripple/commit/979b2303a98cc85669c899bd3aff757f72a1e7c8)]:
  - @tsrx/core@0.1.49

## 0.3.110

### Patch Changes

- [#1380](https://github.com/Ripple-TS/ripple/pull/1380)
  [`81859da`](https://github.com/Ripple-TS/ripple/commit/81859da03464b8865304c70ea2b8b1245018af2c)
  Thanks [@trueadm](https://github.com/trueadm)! - Parse, preserve, and format
  static and dynamic deferred imports. Enable deferred-import evaluation in the
  Rspack integrations; static imports require Rspack 1.6 or newer and dynamic
  imports require Rspack 2 or newer.
- Updated dependencies
  [[`81859da`](https://github.com/Ripple-TS/ripple/commit/81859da03464b8865304c70ea2b8b1245018af2c)]:
  - @tsrx/core@0.1.48

## 0.3.109

### Patch Changes

- Updated dependencies
  [[`302dc74`](https://github.com/Ripple-TS/ripple/commit/302dc74143f4143ec7136c036510d258a7866c8a)]:
  - @tsrx/core@0.1.47

## 0.3.108

### Patch Changes

- [#1376](https://github.com/Ripple-TS/ripple/pull/1376)
  [`7065ecc`](https://github.com/Ripple-TS/ripple/commit/7065ecc5be0a8d5152ff57f23b44e359f513cf30)
  Thanks [@trueadm](https://github.com/trueadm)! - Keep JSX children glued across
  a whitespace-free text boundary, matching vanilla Prettier.
  `{state.owner}/{state.repoName}` and `{a}some text{b}` now stay on one line
  instead of each child being split onto its own line, while whitespace-separated
  siblings and directly adjacent expressions or elements (`{a} / {b}`, `{a}{b}`,
  `</p><p>`) still get their own lines.

## 0.3.107

### Patch Changes

- Updated dependencies
  [[`21a43da`](https://github.com/Ripple-TS/ripple/commit/21a43da09713f28c5d2ae73633e5ca56e4cd8d1f)]:
  - @tsrx/core@0.1.46

## 0.3.106

### Patch Changes

- [#1372](https://github.com/Ripple-TS/ripple/pull/1372)
  [`2911cd8`](https://github.com/Ripple-TS/ripple/commit/2911cd80e12d3ade41c751025fbc2249ef3f53c4)
  Thanks [@trueadm](https://github.com/trueadm)! - Break long type parameter lists
  one per line with a trailing comma, like vanilla prettier, instead of emitting
  one overlong line. The `<T,>` trailing-comma preservation now only applies to
  single-param arrow function generics, where the comma is syntactically
  meaningful. Function signatures group parameters with the return type so the
  fitter prefers breaking the parameter list, and type reference arguments can now
  break too, hugging a single object-type argument.

- [#1369](https://github.com/Ripple-TS/ripple/pull/1369)
  [`a1bc871`](https://github.com/Ripple-TS/ripple/commit/a1bc871a7eea6bd9b9273c8bbfccf84f4ff32e25)
  Thanks [@trueadm](https://github.com/trueadm)! - Keep required parentheses
  around low-precedence `as`/`satisfies` operands (`(a ?? b) as string` no longer
  loses its cast grouping), print the definite-assignment assertion on variable
  declarations (`let x!: T`), and make formatting single-pass idempotent: wrap
  return/throw arguments that carry own-line leading comments in parentheses
  instead of letting ASI detach them, decide arrow-body and array-element breaking
  from the printed doc rather than the original source span, and keep simple
  `as`-cast text holes inline in JSX. The test suite now formats every case twice
  and asserts byte-equal output.

- [#1370](https://github.com/Ripple-TS/ripple/pull/1370)
  [`c4858d4`](https://github.com/Ripple-TS/ripple/commit/c4858d40c3ac578974ce06ac4051193fe66ade04)
  Thanks [@trueadm](https://github.com/trueadm)! - Keep comments attached to their
  TypeScript type arguments. `TSTypeReference` printed `<...>` type arguments as a
  flat comma join, which jammed a param's leading and trailing comments together
  inline (in reversed order) and needed two passes to converge. Type arguments now
  print through `printTSTypeParameterInstantiation`, so the list breaks like
  standard prettier: trailing comments stay on their param's line, own-line
  leading comments stay above their param, and a lone object-type argument still
  hugs the angle brackets (`Foo<{ ... }>`).

- Updated dependencies
  [[`e9e122f`](https://github.com/Ripple-TS/ripple/commit/e9e122f8620c4b52671b294364a12a65091e0c98)]:
  - @tsrx/core@0.1.45

## 0.3.105

## 0.3.104

### Patch Changes

- [#1360](https://github.com/Ripple-TS/ripple/pull/1360)
  [`fdd492d`](https://github.com/Ripple-TS/ripple/commit/fdd492d8c0e48714c48aa74902f297b135145da0)
  Thanks [@trueadm](https://github.com/trueadm)! - Format embedded `<style>`
  blocks in standalone Prettier, preserve CSS lines when embedding is unavailable,
  and keep fitting binary or logical JSX children inline.

## 0.3.103

### Patch Changes

- Updated dependencies
  [[`c66215d`](https://github.com/Ripple-TS/ripple/commit/c66215dbd13313a45bc799d5643d2599b3d70d85)]:
  - @tsrx/core@0.1.44

## 0.3.102

### Patch Changes

- [#1356](https://github.com/Ripple-TS/ripple/pull/1356)
  [`26ff327`](https://github.com/Ripple-TS/ripple/commit/26ff327d1223dbc51ced0dd3dd365dd430a173fd)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Print TypeScript
  type-predicate return types (`value is string`, `asserts x is T`, `asserts x`,
  `this is Element`). Previously `TSTypePredicate` had no printer case and
  formatted as `/* Unknown: TSTypePredicate */`, corrupting the file.

## 0.3.101

### Patch Changes

- Updated dependencies
  [[`73f7eb4`](https://github.com/Ripple-TS/ripple/commit/73f7eb457dd9cc37364ba49b2ddfd56995fd07b0)]:
  - @tsrx/core@0.1.43

## 0.3.100

### Patch Changes

- [#1352](https://github.com/Ripple-TS/ripple/pull/1352)
  [`b36ec19`](https://github.com/Ripple-TS/ripple/commit/b36ec1930764f447585a6c31c17bc63b3596511a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep the `type` keyword when
  printing `export type { X } from '…'` and inline `export { type X, y }`
  specifiers, and the `declare` keyword on ambient `declare module '…' { … }`
  declarations. Previously formatting stripped them, turning type-only re-exports
  into runtime re-exports of nonexistent bindings and leaving invalid
  `module '…' { … }` output.

- Updated dependencies
  [[`b36ec19`](https://github.com/Ripple-TS/ripple/commit/b36ec1930764f447585a6c31c17bc63b3596511a)]:
  - @tsrx/core@0.1.42

## 0.3.99

### Patch Changes

- Updated dependencies
  [[`5f5726d`](https://github.com/Ripple-TS/ripple/commit/5f5726d164926f480454143895bf035c9c30929b)]:
  - @tsrx/core@0.1.41

## 0.3.98

## 0.3.97

### Patch Changes

- Updated dependencies
  [[`586c6df`](https://github.com/Ripple-TS/ripple/commit/586c6df1dfe52f098d6b48fd94414f69d5e2020d)]:
  - @tsrx/core@0.1.40

## 0.3.96

### Patch Changes

- Updated dependencies
  [[`09efc09`](https://github.com/Ripple-TS/ripple/commit/09efc09d5149b8ffe9b6334c48ea6b2b4a1795dc)]:
  - @tsrx/core@0.1.39

## 0.3.95

### Patch Changes

- [#1335](https://github.com/Ripple-TS/ripple/pull/1335)
  [`2b12d08`](https://github.com/Ripple-TS/ripple/commit/2b12d08af0bf9494c684340eb7c22b5febe02328)
  Thanks [@trueadm](https://github.com/trueadm)! - fix(prettier-plugin): keep
  author parens on same-precedence, same-operator right operands — `a - (b - c)`,
  `a / (b / c)`, and `'x' + (n + 1)` no longer reformat to a regrouped
  (semantics-changing) chain; `(a ** b) ** c` keeps its left-operand parens since
  `**` is right-associative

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
  - @tsrx/core@0.1.38

## 0.3.93

## 0.3.92

## 0.3.91

### Patch Changes

- Updated dependencies
  [[`a109586`](https://github.com/Ripple-TS/ripple/commit/a109586774227b4026ffbd813a956e231edb1005)]:
  - @tsrx/core@0.1.37

## 0.3.90

### Patch Changes

- [#1324](https://github.com/Ripple-TS/ripple/pull/1324)
  [`1925074`](https://github.com/Ripple-TS/ripple/commit/1925074254de0e61c8578cba136c50ea8f89cd35)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Minor adjustments from
  @tsrx/ripple moving to the parser ast vs its own version

- Updated dependencies
  [[`1925074`](https://github.com/Ripple-TS/ripple/commit/1925074254de0e61c8578cba136c50ea8f89cd35)]:
  - @tsrx/core@0.1.36

## 0.3.89

### Patch Changes

- Updated dependencies
  [[`51eed86`](https://github.com/Ripple-TS/ripple/commit/51eed869b7ea26b5554893c9f8dd363f2d2121bc)]:
  - @tsrx/core@0.1.35

## 0.3.88

## 0.3.87

### Patch Changes

- [#1315](https://github.com/Ripple-TS/ripple/pull/1315)
  [`cc95ffa`](https://github.com/Ripple-TS/ripple/commit/cc95ffaef3f3d3cd252176ea94308f89739f0212)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Respect `// prettier-ignore`
  (and `/* prettier-ignore */`) directives. A node immediately preceded by a
  `prettier-ignore` comment is now emitted verbatim from the original source
  instead of being reformatted, matching Prettier core behavior. This works for
  statements, JSX elements, and fragments.
- Updated dependencies
  [[`cc95ffa`](https://github.com/Ripple-TS/ripple/commit/cc95ffaef3f3d3cd252176ea94308f89739f0212)]:
  - @tsrx/core@0.1.34

## 0.3.86

## 0.3.85

### Patch Changes

- Updated dependencies
  [[`ba498cd`](https://github.com/Ripple-TS/ripple/commit/ba498cde76e9f83235ce91da825f403a28441bff),
  [`313b351`](https://github.com/Ripple-TS/ripple/commit/313b3513e4a959dd80b546da41c798066c5ccb0f),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`bbe6e74`](https://github.com/Ripple-TS/ripple/commit/bbe6e7422c690558f0dfcb3abe5452d4f4cdde91),
  [`0e9f523`](https://github.com/Ripple-TS/ripple/commit/0e9f52358a615c2fc7759544e96c43dccb533c86),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`35ac700`](https://github.com/Ripple-TS/ripple/commit/35ac70052d79efae41bb1df2440fee3f052ca115),
  [`2b65285`](https://github.com/Ripple-TS/ripple/commit/2b65285bfcd4c6a0aa93d7fa0b25082e6ec74e1f),
  [`f55466b`](https://github.com/Ripple-TS/ripple/commit/f55466bde65d0cff00c0c4525af9d68ae794ffd2),
  [`b887deb`](https://github.com/Ripple-TS/ripple/commit/b887debf5f47e63d73184ac218ec8b3542a5e21c),
  [`3668c5f`](https://github.com/Ripple-TS/ripple/commit/3668c5fe9cdaca4862707d653d23af94780f42af)]:
  - @tsrx/core@0.1.33

## 0.3.84

### Patch Changes

- Updated dependencies
  [[`cc3176b`](https://github.com/Ripple-TS/ripple/commit/cc3176b4e40021021986830bdfa3295530715432),
  [`cc3176b`](https://github.com/Ripple-TS/ripple/commit/cc3176b4e40021021986830bdfa3295530715432)]:
  - @tsrx/core@0.1.32

## 0.3.83

### Patch Changes

- Updated dependencies
  [[`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e),
  [`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e)]:
  - @tsrx/core@0.1.31

## 0.3.82

### Patch Changes

- Updated dependencies
  [[`b104604`](https://github.com/Ripple-TS/ripple/commit/b10460473fec0ee68b4963cbc2a3d9d5bb3bc633)]:
  - @tsrx/core@0.1.30

## 0.3.81

### Patch Changes

- [#1260](https://github.com/Ripple-TS/ripple/pull/1260)
  [`b1256fd`](https://github.com/Ripple-TS/ripple/commit/b1256fdb5bf279ee7dd20bf1a71dcfccc47e279c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Make style scope hashes
  unique per style block and per file. The hash was derived from the style block's
  content alone, so two `<style>` blocks with identical CSS — in different
  components of the same file, or in different files — collided and shared a
  scope. The hash input now includes the filename and the line/column where the
  `<style>` tag starts. Because the filename may be an absolute path, the hash
  also switched from the reversible djb2 hash to the truncated SHA-256 hash so
  file structure can't be recovered from class names in the shipped bundle.

  The `filename` parameter of `parse`, `parseModule`, and the per-target `parse`
  wrappers is now required (typed as a non-empty string), and parsing a `<style>`
  element without one throws a clear error instead of silently seeding the hash
  with an empty name. The prettier plugin and eslint parser pass their host's file
  path through, falling back to a plugin-specific placeholder when formatting or
  linting in-memory text.

- Updated dependencies
  [[`67de047`](https://github.com/Ripple-TS/ripple/commit/67de047d103f39673b25910e1a97760278820999),
  [`1c645c8`](https://github.com/Ripple-TS/ripple/commit/1c645c8f854df23bb1271b3402d1885616b525cd),
  [`b1256fd`](https://github.com/Ripple-TS/ripple/commit/b1256fdb5bf279ee7dd20bf1a71dcfccc47e279c)]:
  - @tsrx/core@0.1.29

## 0.3.80

### Patch Changes

- [#1256](https://github.com/Ripple-TS/ripple/pull/1256)
  [`f1a4c10`](https://github.com/Ripple-TS/ripple/commit/f1a4c10d2ad8ed604375f36f7ae3b653fe95ed1a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep trailing comments on
  `{expr}` template children. The JSX printers build the `{ … }` form inline and
  only emitted the container's leading comments, so a trailing comment on the same
  line (`{q} // hey`) was dropped from the formatted output. Trailing line and
  block comments now print after the closing `}`, staying on the child's line.
- Updated dependencies
  [[`f001849`](https://github.com/Ripple-TS/ripple/commit/f00184940979a77cbf6873a811caaaa436feab46),
  [`4af2591`](https://github.com/Ripple-TS/ripple/commit/4af259139d118a27d177531aa6a21435a3f3a015),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482),
  [`f1a4c10`](https://github.com/Ripple-TS/ripple/commit/f1a4c10d2ad8ed604375f36f7ae3b653fe95ed1a)]:
  - @tsrx/core@0.1.28

## 0.3.79

### Patch Changes

- [#1244](https://github.com/Ripple-TS/ripple/pull/1244)
  [`60a78c9`](https://github.com/Ripple-TS/ripple/commit/60a78c9def09eed6d706c42bc751d2d051d1d57f)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Strip `/* … */` block
  comments from template text on all targets. The template raw-text scanner only
  recognized line comments, so block comments in text position leaked into
  compiled output (production templates, server output, and to_ts virtual code)
  and, in one position, were both recorded as a comment and kept as text. Block
  comments are now removed from `JSXText` and recorded as comments everywhere, and
  the Prettier plugin prints them back (including before closing tags/fragments
  and in comment-only bodies) instead of relying on the leaked text.
- Updated dependencies
  [[`60a78c9`](https://github.com/Ripple-TS/ripple/commit/60a78c9def09eed6d706c42bc751d2d051d1d57f)]:
  - @tsrx/core@0.1.27

## 0.3.78

### Patch Changes

- [#1240](https://github.com/Ripple-TS/ripple/pull/1240)
  [`92982ee`](https://github.com/Ripple-TS/ripple/commit/92982ee5cd2e6d971b5b650ec1df70483c9716aa)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add parser, formatter, and
  compiler support for `<{expr}>` dynamic element tags.

- Updated dependencies
  [[`92982ee`](https://github.com/Ripple-TS/ripple/commit/92982ee5cd2e6d971b5b650ec1df70483c9716aa),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9)]:
  - @tsrx/core@0.1.26

## 0.3.77

### Patch Changes

- [`ddceb36`](https://github.com/Ripple-TS/ripple/commit/ddceb36d26d7c8b774fbdfb8b02c1a6dddbec22f)
  Thanks [@trueadm](https://github.com/trueadm)! - Preserve authored multiline
  whitespace around single JSXText children.

- [`586714e`](https://github.com/Ripple-TS/ripple/commit/586714ed343f9f8aade36f8d6d4fcf81036b374f)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Format empty try, pending,
  catch, and finally blocks across multiple lines.

- Updated dependencies
  [[`d14ec84`](https://github.com/Ripple-TS/ripple/commit/d14ec84f26233e514be9e59ffc94e61db5089587),
  [`921fb9c`](https://github.com/Ripple-TS/ripple/commit/921fb9ce6485db41527b631f5236b7abbac74986),
  [`1693c9e`](https://github.com/Ripple-TS/ripple/commit/1693c9e6daf1421e71171fe3c50e37adfc858b69)]:
  - @tsrx/core@0.1.25

## 0.3.76

### Patch Changes

- [#1229](https://github.com/Ripple-TS/ripple/pull/1229)
  [`6fd49c9`](https://github.com/Ripple-TS/ripple/commit/6fd49c9dd737e889844e254763f66e13ea4a7241)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Replace the removed `<@...>`
  dynamic tag syntax with runtime `Dynamic` helpers. Ripple now exports `Dynamic`
  and reuses its composite runtime path for dynamic elements/components, while
  React, Preact, Solid, and Vue expose target-specific `Dynamic` helpers with
  typed `is` props.

  React, Preact, Solid, and Vue now mark imported runtime `Dynamic` elements
  during shared JSX analysis so scoped CSS classes are applied through aliases
  without treating local components named `Dynamic` as runtime elements.

  Dynamic component prop forwarding now uses a shared core runtime helper that
  excludes the internal `is` prop without snapshotting getter-backed reactive
  props.

  The TSRX parser, transforms, analyzers, prettier support, and related tests no
  longer recognize dynamic tag syntax. Stale JSX identifier `tracked` plumbing
  from that parser path has also been removed.

- Updated dependencies
  [[`6fd49c9`](https://github.com/Ripple-TS/ripple/commit/6fd49c9dd737e889844e254763f66e13ea4a7241)]:
  - @tsrx/core@0.1.24

## 0.3.75

### Patch Changes

- Updated dependencies
  [[`9eb4819`](https://github.com/Ripple-TS/ripple/commit/9eb4819cede6da7e93cbcd2bdf284bcb42d40464),
  [`88a254c`](https://github.com/Ripple-TS/ripple/commit/88a254c69953a5ace33bc10047f11052ec598672),
  [`ba3a7f6`](https://github.com/Ripple-TS/ripple/commit/ba3a7f6485ea163e60cc0750a8e8b06b50728009),
  [`ac6f358`](https://github.com/Ripple-TS/ripple/commit/ac6f3582ca0b2814004439c882d6aa735c8afe50),
  [`78ffa8d`](https://github.com/Ripple-TS/ripple/commit/78ffa8d90fd01e85bf34e5c6adef0e51caae8da7),
  [`16560cb`](https://github.com/Ripple-TS/ripple/commit/16560cb466430bdbe8749d9491bc79e69e58d02c),
  [`4be6e54`](https://github.com/Ripple-TS/ripple/commit/4be6e54bbfee20927adca473648a94aa173d7d77),
  [`2b67f83`](https://github.com/Ripple-TS/ripple/commit/2b67f83d7ed7eab7a39bc33524fcf73f737d977e),
  [`9918c52`](https://github.com/Ripple-TS/ripple/commit/9918c52e954f2b8e1a994892e7c555e8277f2d59),
  [`e8493be`](https://github.com/Ripple-TS/ripple/commit/e8493be0b3489f402105297251e1919c103c2360),
  [`c424675`](https://github.com/Ripple-TS/ripple/commit/c424675102a9edd4f1e356fb6db30124a9c2d885)]:
  - @tsrx/core@0.1.23

## 0.3.74

### Patch Changes

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `@empty { ... }` fallbacks
  for TSRX `@for` loops, require prefixed template continuation clauses such as
  `@else`, `@empty`, `@pending`, `@catch`, `@case`, and `@default`, and reject
  direct `continue`, `break`, and `return` statements inside `@for` loop bodies
  and `@if` template branches.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Preserve dynamic component
  markers when formatting JSX element names.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Preserve spaces between inline
  JSX text and expression children in the parser and formatter.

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
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)]:
  - @tsrx/core@0.1.22

## 0.3.73

### Patch Changes

- [#1191](https://github.com/Ripple-TS/ripple/pull/1191)
  [`e738e11`](https://github.com/Ripple-TS/ripple/commit/e738e1153694f56f35cfcab8982d897d7199d85a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Avoid stringifying adjacent
  TSRX expression children when either expression contains a function call, and
  preserve parentheses around TypeScript assertions before non-null assertions
  when formatting.

- [#1198](https://github.com/Ripple-TS/ripple/pull/1198)
  [`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)
  Thanks [@trueadm](https://github.com/trueadm)! - Remove the unused namespaced
  TSX island feature and React bridge package.

- [#1193](https://github.com/Ripple-TS/ripple/pull/1193)
  [`de2daa9`](https://github.com/Ripple-TS/ripple/commit/de2daa9c45d3d13249a41667e208b1d223fa5594)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep originally single-line
  TSRX text and expression children inline when they fit.

- Updated dependencies
  [[`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21),
  [`e00f596`](https://github.com/Ripple-TS/ripple/commit/e00f5961d5668c054435c8a366ef2a6da6e4a381)]:
  - @tsrx/core@0.1.21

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
  - @tsrx/core@0.1.20

## 0.3.71

### Patch Changes

- Updated dependencies
  [[`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc),
  [`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc)]:
  - @tsrx/core@0.1.19

## 0.3.70

### Patch Changes

- Updated dependencies
  [[`5c0b0ff`](https://github.com/Ripple-TS/ripple/commit/5c0b0ff031ddfb319bb048d627e2d2a2a49c1f1d)]:
  - @tsrx/core@0.1.18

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
  - @tsrx/core@0.1.17

## 0.3.68

### Patch Changes

- Updated dependencies
  [[`d045396`](https://github.com/Ripple-TS/ripple/commit/d0453962cfe1df7a98a0981b0bf3e5729195a9ae)]:
  - @tsrx/core@0.1.16

## 0.3.67

### Patch Changes

- [#1173](https://github.com/Ripple-TS/ripple/pull/1173)
  [`ea717f2`](https://github.com/Ripple-TS/ripple/commit/ea717f2ac20901aca59946c1cea8066c28a4220c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve comments inside
  destructured typed parameters and type literals during formatting.

- [#1173](https://github.com/Ripple-TS/ripple/pull/1173)
  [`ea717f2`](https://github.com/Ripple-TS/ripple/commit/ea717f2ac20901aca59946c1cea8066c28a4220c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Format multiline TypeScript
  union types with leading operators and normalize simple cast unions inline.

- Updated dependencies
  [[`ea717f2`](https://github.com/Ripple-TS/ripple/commit/ea717f2ac20901aca59946c1cea8066c28a4220c),
  [`d083ab8`](https://github.com/Ripple-TS/ripple/commit/d083ab8e802259fa6d8b7bf9bb64d4be899848c4)]:
  - @tsrx/core@0.1.15

## 0.3.66

### Patch Changes

- [#1169](https://github.com/Ripple-TS/ripple/pull/1169)
  [`bf1cb96`](https://github.com/Ripple-TS/ripple/commit/bf1cb96f2ea9b325e30f5a051c451f92659d20f9)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Type host `ref={...}`
  attributes, named ref props, and generated ref keys so inline callbacks
  `{ref ...}` receive element-specific JSX types.

  Exclude `returnType` from the compiler types that use typeAnnotation instead due
  to the way `@sveltejs/acorn-typescript` parses them.

- Updated dependencies
  [[`1dc0331`](https://github.com/Ripple-TS/ripple/commit/1dc0331f7b7296545ee459dc31a92057871cbb0d),
  [`bf1cb96`](https://github.com/Ripple-TS/ripple/commit/bf1cb96f2ea9b325e30f5a051c451f92659d20f9)]:
  - @tsrx/core@0.1.14

## 0.3.65

### Patch Changes

- [`767e645`](https://github.com/Ripple-TS/ripple/commit/767e645147e11b1b4d37e4b7a3cfdbc834c4a07f)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep `?? null` fallback
  formatting inline when the expression is used as a ternary test.

- [#1161](https://github.com/Ripple-TS/ripple/pull/1161)
  [`c31368c`](https://github.com/Ripple-TS/ripple/commit/c31368cf47c2fe1a101fb8ef7d9b4ff4a939d17a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Avoid forcing parentheses
  around template arrow returns in JSX attributes and format explicit `<tsx>`
  blocks across lines.

- [#1160](https://github.com/Ripple-TS/ripple/pull/1160)
  [`08de536`](https://github.com/Ripple-TS/ripple/commit/08de5367a6d93b687577cd936aac82adc27e7775)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Print TypeScript
  `satisfies` expressions instead of replacing them with unknown-node comments.

- Updated dependencies
  [[`95c2976`](https://github.com/Ripple-TS/ripple/commit/95c2976b9ec2c20c4160ad13b636c1ed03e863ef)]:
  - @tsrx/core@0.1.13

## 0.3.64

### Patch Changes

- [#1157](https://github.com/Ripple-TS/ripple/pull/1157)
  [`f06059c`](https://github.com/Ripple-TS/ripple/commit/f06059cdfd897f380169ea528e93196073afc768)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix formatting for
  expression-bodied arrows that return long generic optional calls with nullish
  fallbacks.

## 0.3.63

### Patch Changes

- [#1155](https://github.com/Ripple-TS/ripple/pull/1155)
  [`b135007`](https://github.com/Ripple-TS/ripple/commit/b135007e4ebfc87b789b49b7c6af38e633b689f0)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Preserve required
  parentheses around assignment expressions in precedence-sensitive expression
  contexts.

- [#1153](https://github.com/Ripple-TS/ripple/pull/1153)
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve comments before TSRX
  expressions that follow nested `<tsx>` and `<tsrx>` blocks, and keep nested
  `<tsx>` initializer semicolons attached.

- Updated dependencies
  [[`2acbbea`](https://github.com/Ripple-TS/ripple/commit/2acbbea9253ac8f516fe0d3a7a38331490e6fd8b),
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04)]:
  - @tsrx/core@0.1.12

## 0.3.62

### Patch Changes

- [`dd4088b`](https://github.com/Ripple-TS/ripple/commit/dd4088bb4f0ebec598c73e1f0fab42a8b6dd4edb)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix overindentation for
  multiline object type aliases.

## 0.3.61

### Patch Changes

- Updated dependencies
  [[`0de733f`](https://github.com/Ripple-TS/ripple/commit/0de733f05800df5d3854eb69e012e9aeaf098f8a)]:
  - @tsrx/core@0.1.11

## 0.3.60

### Patch Changes

- [#1143](https://github.com/Ripple-TS/ripple/pull/1143)
  [`12c2fb8`](https://github.com/Ripple-TS/ripple/commit/12c2fb8853eeefbee9fb9206b900ea20104db91c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep closing tags on their
  own line when long direct text children force TSRX elements with attributes to
  expand.

- [#1143](https://github.com/Ripple-TS/ripple/pull/1143)
  [`12c2fb8`](https://github.com/Ripple-TS/ripple/commit/12c2fb8853eeefbee9fb9206b900ea20104db91c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep wrapped direct TSRX text
  children stable across repeated formatting.

- Updated dependencies
  [[`8c064c8`](https://github.com/Ripple-TS/ripple/commit/8c064c888b60e4fcf88f6828e51792b3bba5797a)]:
  - @tsrx/core@0.1.10

## 0.3.59

### Patch Changes

- [#1135](https://github.com/Ripple-TS/ripple/pull/1135)
  [`b1d6de0`](https://github.com/Ripple-TS/ripple/commit/b1d6de05912aca4cf40af68f291851eda706140c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Support sole-child
  `{html ...}` raw HTML lowering for React, Preact, Solid and Vue targets, while
  keeping Ripple's existing child raw HTML behavior unchanged.

- [#1136](https://github.com/Ripple-TS/ripple/pull/1136)
  [`e48ea68`](https://github.com/Ripple-TS/ripple/commit/e48ea6837591d9c9a46d31cf951ddf69117adf6e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Break long nested TypeScript
  conditional type aliases across multiple lines when formatting TSRX files.

- Updated dependencies
  [[`b1d6de0`](https://github.com/Ripple-TS/ripple/commit/b1d6de05912aca4cf40af68f291851eda706140c)]:
  - @tsrx/core@0.1.9

## 0.3.58

### Patch Changes

- Updated dependencies
  [[`b54fdfc`](https://github.com/Ripple-TS/ripple/commit/b54fdfc3ebfea29ac613307b76732c5bf5f49ab5),
  [`165703c`](https://github.com/Ripple-TS/ripple/commit/165703c588b52f3dc0d26c06187f21700d448693)]:
  - @tsrx/core@0.1.8

## 0.3.57

### Patch Changes

- Updated dependencies
  [[`2b1f746`](https://github.com/Ripple-TS/ripple/commit/2b1f7469ab31713140a5baf912a19fa8eedb9234),
  [`e4a04dd`](https://github.com/Ripple-TS/ripple/commit/e4a04ddb4bbc8e21a9c7c2c65b179d764b72e4fb)]:
  - @tsrx/core@0.1.7

## 0.3.56

### Patch Changes

- [`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Republish version with the
  new publish.yaml workflow

- Updated dependencies
  [[`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)]:
  - @tsrx/core@0.1.6

## 0.3.55

### Patch Changes

- [`8b50197`](https://github.com/Ripple-TS/ripple/commit/8b501978b0ab57b6d7df0238a493b2e243e79cb4)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep a single object argument
  attached to the call parentheses when the object wraps.

- Updated dependencies
  [[`de27e18`](https://github.com/Ripple-TS/ripple/commit/de27e182d002ea736aee992acca4cbf9873a307d),
  [`59e1e32`](https://github.com/Ripple-TS/ripple/commit/59e1e328607598fe342abbba35f76e5fadb9ca5c),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`18b4aef`](https://github.com/Ripple-TS/ripple/commit/18b4aefa8127e56a9f1b3058da2d4d2172551579)]:
  - @tsrx/core@0.1.5

## 0.3.54

### Patch Changes

- Updated dependencies
  [[`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26),
  [`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26),
  [`509170b`](https://github.com/Ripple-TS/ripple/commit/509170ba3cecc611ba1798575c70555070665736)]:
  - @tsrx/core@0.1.4

## 0.3.53

### Patch Changes

- [#1097](https://github.com/Ripple-TS/ripple/pull/1097)
  [`395130b`](https://github.com/Ripple-TS/ripple/commit/395130bdef22f3ea67bc302bca1f2a3610730d72)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Break TSX attributes
  consistently when template-valued TSRX expression props wrap.

- Updated dependencies
  [[`5a59d73`](https://github.com/Ripple-TS/ripple/commit/5a59d73daf60b2652c86ffad2a4eaf3d801e40d7),
  [`4f360f0`](https://github.com/Ripple-TS/ripple/commit/4f360f008edf61492cf85afa646c797c80a73f22),
  [`c042672`](https://github.com/Ripple-TS/ripple/commit/c04267255d35945753ca8090006622c96fa0a14f),
  [`a9d640f`](https://github.com/Ripple-TS/ripple/commit/a9d640f0728996b3f21b452ffe6040e54d82609c),
  [`5a59d73`](https://github.com/Ripple-TS/ripple/commit/5a59d73daf60b2652c86ffad2a4eaf3d801e40d7),
  [`2ae792c`](https://github.com/Ripple-TS/ripple/commit/2ae792cdca7d466e552a330ea965cefec2b1f5a5),
  [`96360f3`](https://github.com/Ripple-TS/ripple/commit/96360f36306180e67ce69e464dd545773e57e8b1)]:
  - @tsrx/core@0.1.3

## 0.3.52

### Patch Changes

- Updated dependencies
  [[`2010290`](https://github.com/Ripple-TS/ripple/commit/20102904d68951b47dce3958f88ddd1fc150e7a1)]:
  - @tsrx/core@0.1.2

## 0.3.51

### Patch Changes

- [`0fdf340`](https://github.com/Ripple-TS/ripple/commit/0fdf3408417a7565a00304b766e958b438b3c834)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Keep sibling children in
  `<tsrx>`, `<tsx>`, and shorthand `<>` fragments on separate formatted lines and
  avoid stale JSX tokenizer state at EOF after compact `<tsrx>` expressions.

- [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Patch packages currently
  versioned at 0.3.50 to fix the bump that caused major 1.0.0 release with a minor
  changeset.

- Updated dependencies
  [[`0fdf340`](https://github.com/Ripple-TS/ripple/commit/0fdf3408417a7565a00304b766e958b438b3c834)]:
  - @tsrx/core@0.1.1
  - @tsrx/ripple@0.1.1

## 0.3.50

### Patch Changes

- Remove the obsolete `ripple` peer dependency.

- [#1088](https://github.com/Ripple-TS/ripple/pull/1088)
  [`2a85e9b`](https://github.com/Ripple-TS/ripple/commit/2a85e9bb73f4d82f2bd2273c33735b4dc7b82d5f)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `<tsrx>...</tsrx>`
  expression fragments for inline native TSRX template values.

- Updated dependencies
  [[`2a85e9b`](https://github.com/Ripple-TS/ripple/commit/2a85e9bb73f4d82f2bd2273c33735b4dc7b82d5f)]:
  - @tsrx/core@0.1.0
  - @tsrx/ripple@0.1.0

## 0.3.49

### Patch Changes

- [#1071](https://github.com/Ripple-TS/ripple/pull/1071)
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add named ref props with
  `prop_name={ref expr}` syntax and expose `isRefProp()` for runtime detection of
  named ref prop values.
- Updated dependencies
  [[`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471)]:
  - @tsrx/core@0.0.28
  - @tsrx/ripple@0.0.30

## 0.3.48

## 0.3.47

### Patch Changes

- [#1057](https://github.com/Ripple-TS/ripple/pull/1057)
  [`b34b95a`](https://github.com/Ripple-TS/ripple/commit/b34b95a808ec801109d1818f4d24ae0bbc00f66b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Enforces a stricter rule for
  components declared inside classes: they must be arrow-function class properties
  (including static), and class component foo() {} method-style declarations are
  no longer supported.

  Removes component method declarations support in favor of using as properties.

- Updated dependencies
  [[`eae7b40`](https://github.com/Ripple-TS/ripple/commit/eae7b4047f4d8cc7a0278fb48ffe630d73a592c6),
  [`29ac6d7`](https://github.com/Ripple-TS/ripple/commit/29ac6d757b376e4102c4c8c8d3d47f7ae3afdd00),
  [`b34b95a`](https://github.com/Ripple-TS/ripple/commit/b34b95a808ec801109d1818f4d24ae0bbc00f66b),
  [`cf60dba`](https://github.com/Ripple-TS/ripple/commit/cf60dbaf9c6be84d6e95f9c5d66b64d8927494c9),
  [`4cd0986`](https://github.com/Ripple-TS/ripple/commit/4cd0986201e960cd8544d0f789d17a217e93f954),
  [`a960343`](https://github.com/Ripple-TS/ripple/commit/a960343169aee906162211c502b6cc6b74e2a124)]:
  - @tsrx/core@0.0.27
  - @tsrx/ripple@0.0.29

## 0.3.46

### Patch Changes

- Updated dependencies
  [[`8125c73`](https://github.com/Ripple-TS/ripple/commit/8125c73b37e7b201dbb0a078e3583c022ceb7687)]:
  - @tsrx/core@0.0.26
  - @tsrx/ripple@0.0.28

## 0.3.45

### Patch Changes

- [#1047](https://github.com/Ripple-TS/ripple/pull/1047)
  [`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Support arrow syntax for
  anonymous component expressions and preserve anonymous component
  function-vs-arrow source form across TSRX and Ripple targets.

- Updated dependencies
  [[`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`3928ac8`](https://github.com/Ripple-TS/ripple/commit/3928ac8816399f9eccfd40081d480042a9d74030)]:
  - @tsrx/core@0.0.25
  - @tsrx/ripple@0.0.27

## 0.3.44

### Patch Changes

- Updated dependencies
  [[`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f),
  [`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f)]:
  - @tsrx/core@0.0.24
  - @tsrx/ripple@0.0.26

## 0.3.43

### Patch Changes

- [#1035](https://github.com/Ripple-TS/ripple/pull/1035)
  [`5c6ee71`](https://github.com/Ripple-TS/ripple/commit/5c6ee71bfd4f5dc443c43eb34e631bb032606faf)
  Thanks [@trueadm](https://github.com/trueadm)! - Replace the removed
  `#style.class` syntax with the `{style "class"}` attribute value directive.

- [#1036](https://github.com/Ripple-TS/ripple/pull/1036)
  [`83b19fd`](https://github.com/Ripple-TS/ripple/commit/83b19fd67aa27eb10e93205dd88c61b13ffbc523)
  Thanks [@trueadm](https://github.com/trueadm)! - Replace Ripple `#server` blocks
  with proposal-aligned `module server` declarations and imports from `server`.
  Preserve Volar mappings for submodule import identifiers after Ripple lowers
  server imports.
- Updated dependencies
  [[`3b2eae2`](https://github.com/Ripple-TS/ripple/commit/3b2eae24dc955325a0379c4773631796865e0f38),
  [`5c6ee71`](https://github.com/Ripple-TS/ripple/commit/5c6ee71bfd4f5dc443c43eb34e631bb032606faf),
  [`83b19fd`](https://github.com/Ripple-TS/ripple/commit/83b19fd67aa27eb10e93205dd88c61b13ffbc523)]:
  - @tsrx/core@0.0.23
  - @tsrx/ripple@0.0.25

## 0.3.42

### Patch Changes

- [#1031](https://github.com/Ripple-TS/ripple/pull/1031)
  [`b4cc83f`](https://github.com/Ripple-TS/ripple/commit/b4cc83f07d8777d5882d1e853493941a3f6224ae)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve generic type
  arguments on JSX component tags (e.g. `<RenderProp<User>>`). They were being
  silently dropped during prettier formatting, during the tsrx → JSX compile
  output for React/Preact/Solid/Vue, and in Ripple's `to_ts` virtual-code output
  used by the language server for typechecking.

- Updated dependencies
  [[`b4cc83f`](https://github.com/Ripple-TS/ripple/commit/b4cc83f07d8777d5882d1e853493941a3f6224ae)]:
  - @tsrx/core@0.0.22
  - @tsrx/ripple@0.0.24

## 0.3.41

### Patch Changes

- Updated dependencies
  [[`76fd362`](https://github.com/Ripple-TS/ripple/commit/76fd3622f3e6432787fadb1a96337541424b25aa)]:
  - @tsrx/core@0.0.21
  - @tsrx/ripple@0.0.23

## 0.3.40

### Patch Changes

- Updated dependencies
  [[`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d),
  [`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d)]:
  - @tsrx/core@0.0.20
  - @tsrx/ripple@0.0.22

## 0.3.39

### Patch Changes

- Updated dependencies
  [[`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108)]:
  - @tsrx/core@0.0.19
  - @tsrx/ripple@0.0.21

## 0.3.38

### Patch Changes

- Updated dependencies
  [[`088299c`](https://github.com/Ripple-TS/ripple/commit/088299ce94a6022c017ce2e56c7e1b59bd5973f7),
  [`bce43be`](https://github.com/Ripple-TS/ripple/commit/bce43be304812ca04dd8d196e2439f28ea392237)]:
  - @tsrx/core@0.0.18
  - @tsrx/ripple@0.0.20

## 0.3.37

### Patch Changes

- [#1002](https://github.com/Ripple-TS/ripple/pull/1002)
  [`c631ab0`](https://github.com/Ripple-TS/ripple/commit/c631ab0076b7e2cb30f4998101b54c3a86e78c61)
  Thanks [@trueadm](https://github.com/trueadm)! - Align direct double-quoted TSRX
  text children with quoted JSX attribute text by decoding character references
  and treating backslashes as literal text. Preserve the direct quoted form in the
  Prettier plugin and highlight it as JSX text in the TextMate grammar.

- Updated dependencies
  [[`c631ab0`](https://github.com/Ripple-TS/ripple/commit/c631ab0076b7e2cb30f4998101b54c3a86e78c61)]:
  - @tsrx/core@0.0.17
  - @tsrx/ripple@0.0.19

## 0.3.36

### Patch Changes

- Updated dependencies
  [[`f660969`](https://github.com/Ripple-TS/ripple/commit/f66096972bc8d2f03061e6018d03e40207761aaa)]:
  - @tsrx/core@0.0.16
  - @tsrx/ripple@0.0.18

## 0.3.35

### Patch Changes

- Updated dependencies
  [[`0ad85f1`](https://github.com/Ripple-TS/ripple/commit/0ad85f1107ce9bddb72cee44b908a34c5264c0b5),
  [`7684132`](https://github.com/Ripple-TS/ripple/commit/7684132ed71db6c550ecbe1c623975ddbed96be5)]:
  - @tsrx/core@0.0.15
  - @tsrx/ripple@0.0.17

## 0.3.34

### Patch Changes

- [#976](https://github.com/Ripple-TS/ripple/pull/976)
  [`2fcacb4`](https://github.com/Ripple-TS/ripple/commit/2fcacb471d7780074f92b20c9b394f7650a941bb)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve named and optional
  TypeScript tuple members when formatting.

- Updated dependencies
  [[`cf4f06e`](https://github.com/Ripple-TS/ripple/commit/cf4f06e8bcbb41f863d047dfaa6d9d17ed212163),
  [`fcd25aa`](https://github.com/Ripple-TS/ripple/commit/fcd25aa549db0d56ccbd596b657b856a5061e20f),
  [`30126c7`](https://github.com/Ripple-TS/ripple/commit/30126c753c3a08809bacd07c8cf2eca84e8f8cbb),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`3ddb1a9`](https://github.com/Ripple-TS/ripple/commit/3ddb1a92ffeb48a7d47c445b929b982a2b96e123),
  [`fee8620`](https://github.com/Ripple-TS/ripple/commit/fee8620fa4e82a7c7e4adb3e434e9db552a3e157),
  [`2fcacb4`](https://github.com/Ripple-TS/ripple/commit/2fcacb471d7780074f92b20c9b394f7650a941bb)]:
  - @tsrx/core@0.0.14
  - @tsrx/ripple@0.0.16

## 0.3.33

### Patch Changes

- [#963](https://github.com/Ripple-TS/ripple/pull/963)
  [`112cfd9`](https://github.com/Ripple-TS/ripple/commit/112cfd9fbfd4412efea543abc55deceb186cf351)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve JSX spread
  attributes inside explicit `<tsx>` blocks.

- Updated dependencies
  [[`a9f706d`](https://github.com/Ripple-TS/ripple/commit/a9f706d6626dc1a9e8505d9ea8f16989b2b024b3),
  [`3e07109`](https://github.com/Ripple-TS/ripple/commit/3e071098508449158fa11f2ae48c912d4d673b68),
  [`112cfd9`](https://github.com/Ripple-TS/ripple/commit/112cfd9fbfd4412efea543abc55deceb186cf351)]:
  - @tsrx/core@0.0.13
  - @tsrx/ripple@0.0.15

## 0.3.32

### Patch Changes

- Updated dependencies
  [[`ea56fa0`](https://github.com/Ripple-TS/ripple/commit/ea56fa021798afe8621699d11b7e1d9e675cbfb4)]:
  - @tsrx/core@0.0.12
  - @tsrx/ripple@0.0.14

## 0.3.31

### Patch Changes

- Updated dependencies
  [[`7529e1f`](https://github.com/Ripple-TS/ripple/commit/7529e1fe3f0870319bd3399501fd2eb43c516065)]:
  - @tsrx/core@0.0.11
  - @tsrx/ripple@0.0.13

## 0.3.30

### Patch Changes

- [#925](https://github.com/Ripple-TS/ripple/pull/925)
  [`338008a`](https://github.com/Ripple-TS/ripple/commit/338008aff2e935850ca6fb7ebd8df0b8416a2a6c)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix attribute-breaking
  detection so breakable inline docs (such as single-line source object literals
  that may wrap) trigger opening-tag breaking even when they do not contain
  hardline markers.

- Updated dependencies
  [[`7f59ed8`](https://github.com/Ripple-TS/ripple/commit/7f59ed80d7b44c847fb9eb8bf00d4fe9835c3136)]:
  - @tsrx/core@0.0.10
  - @tsrx/ripple@0.0.12

## 0.3.29

### Patch Changes

- [#931](https://github.com/Ripple-TS/ripple/pull/931)
  [`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Preserve `<>...</>` fragment
  shorthand when formatting TSX expressions instead of rewriting it to
  `<tsx>...</tsx>`.

- Updated dependencies
  [[`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a),
  [`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a)]:
  - @tsrx/core@0.0.9
  - @tsrx/ripple@0.0.11

## 0.3.28

### Patch Changes

- Updated dependencies
  [[`4292598`](https://github.com/Ripple-TS/ripple/commit/42925982e88f48f0af6cc74deeaa3c17bc6657cf),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8)]:
  - @tsrx/core@0.0.8
  - @tsrx/ripple@0.0.10

## 0.3.27

### Patch Changes

- [#922](https://github.com/Ripple-TS/ripple/pull/922)
  [`0364a03`](https://github.com/Ripple-TS/ripple/commit/0364a03766ad6810d256c0be1f1c93bcbbab3c67)
  Thanks [@trueadm](https://github.com/trueadm)! - Prefer breaking all JSX
  attributes onto separate lines instead of breaking expression values inline when
  an attribute value would cause a line break (e.g. multiline objects, ternaries).
  This makes element hierarchy easier to identify at a glance.

## 0.3.26

### Patch Changes

- [`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Correct package versions.

- Updated dependencies
  [[`fab49f7`](https://github.com/Ripple-TS/ripple/commit/fab49f7da8ec13c981f1c7b3102703d0c349fc1e)]:
  - @tsrx/core@0.0.7
  - @tsrx/ripple@0.0.9

## 1.0.1

### Patch Changes

- Updated dependencies
  [[`316cba1`](https://github.com/Ripple-TS/ripple/commit/316cba18614e5ef59dce15e0de6e720eb922955f)]:
  - @tsrx/ripple@0.0.8

## 1.0.0

### Patch Changes

- [#913](https://github.com/Ripple-TS/ripple/pull/913)
  [`ac6dbe7`](https://github.com/Ripple-TS/ripple/commit/ac6dbe70e9575c39f5ed9df12abe4600cef48aa3)
  Thanks [@trueadm](https://github.com/trueadm)! - Rename the Prettier plugin
  package to `@tsrx/prettier-plugin` and update local consumers and editor
  guidance to use the new package name.

- Updated dependencies
  [[`e9da9cb`](https://github.com/Ripple-TS/ripple/commit/e9da9cbdd42c28f129ee643366c06f8779b8f931)]:
  - @tsrx/core@0.0.6
  - @tsrx/ripple@0.0.7

## 0.3.25

## 0.3.24

## 0.3.23

### Patch Changes

- Updated dependencies
  [[`d027c6c`](https://github.com/Ripple-TS/ripple/commit/d027c6c84fd3ba7c577c52b9fdade77e7ff886e0),
  [`73ceaac`](https://github.com/Ripple-TS/ripple/commit/73ceaacd029fb634a62252abdda59ab5f2bec15d)]:
  - @tsrx/core@0.0.5
  - @tsrx/ripple@0.0.6

## 0.3.22

## 0.3.21

## 0.3.20

## 0.3.19

## 0.3.18

## 0.3.17

### Patch Changes

- Updated dependencies
  [[`7f98c10`](https://github.com/Ripple-TS/ripple/commit/7f98c1039f52a56135672b0f9b476af280c81f03)]:
  - @tsrx/core@0.0.4
  - @tsrx/ripple@0.0.5

## 0.3.16

### Patch Changes

- Updated dependencies
  [[`030ff45`](https://github.com/Ripple-TS/ripple/commit/030ff45bc3020cd1b6e1a914fc58af7c8a0e5af1)]:
  - @tsrx/core@0.0.3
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
  - @tsrx/core@0.0.2
  - @tsrx/ripple@0.0.2

## 0.3.13

### Patch Changes

- [#862](https://github.com/Ripple-TS/ripple/pull/862)
  [`48af856`](https://github.com/Ripple-TS/ripple/commit/48af85678d5e1b32bb1c5e3fbb2fb07498bc88a3)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add a release changeset for
  the async tracking work introduced in commit
  `4eb4d6851573d771d65f1e85b1b442ad3cdc53d2`.

  This ships async tracking as a first-class feature in Ripple:
  - remove and prohibit direct component-level `await`; async component flows now
    require using `trackAsync()` (with `trackPending()` for pending state checks)
  - add `trackAsync()` and `trackPending()` support so async values can be read
    through Ripple's reactive runtime using tracked async values
  - update compiler/runtime behavior for `try`/`catch`/`pending` boundaries so
    async pending and error states can render and recover correctly in client and
    SSR paths
  - align `@ripple-ts/compat-react` async boundary behavior with the new Ripple
    async tracking semantics
  - update editor/tooling integration to match the new async syntax/runtime shape

- [`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `.rsrx` support across
  Ripple tooling and rename the repository's tracked `.ripple` modules to `.rsrx`.

## 0.3.12

### Patch Changes

- [#859](https://github.com/Ripple-TS/ripple/pull/859)
  [`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)
  Thanks [@trueadm](https://github.com/trueadm)! - Add first-phase `.tsrx` support
  across the core Ripple tooling so Vite, Rollup, TypeScript, the language server,
  Prettier, ESLint, and editor integrations accept both `.ripple` and `.tsrx`
  files.

## 0.3.11

## 0.3.10

## 0.3.9

## 0.3.8

## 0.3.7

### Patch Changes

- [#832](https://github.com/Ripple-TS/ripple/pull/832)
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix formatting of TypeScript
  interface call signatures with conditional types (including `infer`) so Prettier
  preserves them instead of emitting unknown-node placeholders.

## 0.3.6

## 0.3.5

## 0.3.4

### Patch Changes

- [`92982cd`](https://github.com/Ripple-TS/ripple/commit/92982cd7b918d0afee9334c74765573b30c8a645)
  Thanks [@trueadm](https://github.com/trueadm)! - feat(compiler): add lazy
  destructuring syntax (`&{...}` and `&[...]`)

  Lazy destructuring defers property/index access until the binding is read,
  preserving reactivity for destructured props. Works with default values,
  compound assignment operators, and update expressions.

## 0.3.3

## 0.3.2

## 0.3.1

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

- [#784](https://github.com/Ripple-TS/ripple/pull/784)
  [`d38c8f2`](https://github.com/Ripple-TS/ripple/commit/d38c8f21201c8bb50293d12da2df233353b9837b)
  Thanks [@anubra266](https://github.com/anubra266)! - fix: preserve parentheses
  around IIFE callee in prettier plugin

## 0.2.216

## 0.2.215

## 0.2.214

## 0.2.213

## 0.2.212

## 0.2.211

## 0.2.210

## 0.2.209
