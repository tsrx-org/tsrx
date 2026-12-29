# @tsrx/language-server

## 0.7.34

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.34

## 0.7.33

### Patch Changes

- Updated dependencies
  [[`cbdc1df`](https://github.com/tsrx-org/tsrx/commit/cbdc1dfa1479b804fa59990aa510be5464dd33fb),
  [`870a4ec`](https://github.com/tsrx-org/tsrx/commit/870a4ecbb34b24ed41a0e159108d20787a443082)]:
  - @tsrx/core@0.14.0
  - @tsrx/typescript-plugin@0.7.33

## 0.7.32

### Patch Changes

- Updated dependencies
  [[`2b4a90d`](https://github.com/tsrx-org/tsrx/commit/2b4a90dee1263eb581eb3a283be7c935a00a2ea6),
  [`3833c34`](https://github.com/tsrx-org/tsrx/commit/3833c34a15a44d064a0581f62e16d01525bbecd6),
  [`5629d36`](https://github.com/tsrx-org/tsrx/commit/5629d36d3840a6e8c1a3bc09e30f73f834cbbce2)]:
  - @tsrx/core@0.13.7
  - @tsrx/typescript-plugin@0.7.32

## 0.7.31

### Patch Changes

- Updated dependencies
  [[`3b0e6fe`](https://github.com/tsrx-org/tsrx/commit/3b0e6fe0a5d6924d454268e937766a6486c188e3)]:
  - @tsrx/core@0.13.6
  - @tsrx/typescript-plugin@0.7.31

## 0.7.30

### Patch Changes

- Updated dependencies
  [[`5ac92e4`](https://github.com/tsrx-org/tsrx/commit/5ac92e4e85fb91fdc24263069e6fcc3fe10febb3),
  [`38f3130`](https://github.com/tsrx-org/tsrx/commit/38f31308dff3258c16d1ca333b43f22b88cac47b),
  [`2424ae6`](https://github.com/tsrx-org/tsrx/commit/2424ae69b22f827f57eb89c7b129a431ed702167),
  [`7f35b46`](https://github.com/tsrx-org/tsrx/commit/7f35b46c347ed552b14c56691167b6b8ff094a06)]:
  - @tsrx/core@0.13.5
  - @tsrx/typescript-plugin@0.7.30

## 0.7.29

### Patch Changes

- [#1634](https://github.com/tsrx-org/tsrx/pull/1634)
  [`eab0ea0`](https://github.com/tsrx-org/tsrx/commit/eab0ea0e8b8b9567ea220690edde7ca0afe0a012)
  Thanks [@trueadm](https://github.com/trueadm)! - In an Octane project, the code
  actions at the cursor in a `.tsrx` file now include "Move to module worker"
  (`refactor.move.moduleWorker`,
  [#1630](https://github.com/tsrx-org/tsrx/issues/1630)). It moves the handler,
  `useEffect`, `useMemo` callback or render region at the cursor of a Strong
  module into an export of the file's `module worker` block, and calls that export
  in its place. Octane's compiler decides what can move and writes the edits: the
  server calls the `moveToWorker` export of the project's `octane/compiler`, from
  the same Octane as `octane/compiler/volar`
  ([octanejs/octane#3535](https://github.com/octanejs/octane/pull/3535)), and
  offers nothing with an Octane release that does not export it. When a worker
  would not help, or the move would change what the code does, the action is shown
  disabled with Octane's reason. The moved code is awaited, so the action is a
  refactor the author runs: it is never a quick fix, and "fix all" and code
  actions on save never apply it.
- Updated dependencies
  [[`6b90a22`](https://github.com/tsrx-org/tsrx/commit/6b90a22271246d326be9b2d849e63404b5feedb4),
  [`400d1bb`](https://github.com/tsrx-org/tsrx/commit/400d1bbc1dab2684b38c92dc5eb138866a6230d3),
  [`c6098c8`](https://github.com/tsrx-org/tsrx/commit/c6098c89f05fb85d009416c9b8d7ad44392f7cc5),
  [`c10edda`](https://github.com/tsrx-org/tsrx/commit/c10edda6909ee6e6bf52a94861dfeac6ec2d7ba4)]:
  - @tsrx/core@0.13.4
  - @tsrx/typescript-plugin@0.7.29

## 0.7.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.13.3
  - @tsrx/typescript-plugin@0.7.28

## 0.7.27

### Patch Changes

- [#1621](https://github.com/tsrx-org/tsrx/pull/1621)
  [`78e2b26`](https://github.com/tsrx-org/tsrx/commit/78e2b26f60ab9cf6a550f1cf462ff7952ceb034f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Accept the prereleases
  of TypeScript 7.1 and 7.2 as the `typescript` peer dependency: `typescript@next`
  (now a 7.2 nightly), `typescript@rc` and `typescript@beta`. npm refused to
  install them beside these packages (`ERESOLVE`), although they work.
- Updated dependencies
  [[`51bc3ce`](https://github.com/tsrx-org/tsrx/commit/51bc3ce324af43b5255de4ff6c3d82bc8a090096),
  [`058bf9d`](https://github.com/tsrx-org/tsrx/commit/058bf9dc6c5913365a6d0a603fc71a0eaf7ad386),
  [`096b87b`](https://github.com/tsrx-org/tsrx/commit/096b87b75c0e21dc337d0a67e8858d0866c5c69e),
  [`e94905a`](https://github.com/tsrx-org/tsrx/commit/e94905ae395c2c535b2700a50d9bab61d1adf07a),
  [`78e2b26`](https://github.com/tsrx-org/tsrx/commit/78e2b26f60ab9cf6a550f1cf462ff7952ceb034f),
  [`44e8461`](https://github.com/tsrx-org/tsrx/commit/44e84615324c1461f1d2b3c6b07a962770ed5e65)]:
  - @tsrx/core@0.13.2
  - @tsrx/typescript-plugin@0.7.27

## 0.7.26

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.26

## 0.7.25

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.25

## 0.7.24

### Patch Changes

- Updated dependencies
  [[`fa6e496`](https://github.com/tsrx-org/tsrx/commit/fa6e496dab93ede54c58c8bd603122dabb69527d)]:
  - @tsrx/core@0.13.1
  - @tsrx/typescript-plugin@0.7.24

## 0.7.23

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.23

## 0.7.22

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.22

## 0.7.21

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.21

## 0.7.20

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.20

## 0.7.19

### Patch Changes

- Updated dependencies
  [[`7637f8f`](https://github.com/tsrx-org/tsrx/commit/7637f8fe94e658c6f3e500ab37c7a766227ef953),
  [`2c766d9`](https://github.com/tsrx-org/tsrx/commit/2c766d9f00046c970e8e12fd88b75c600b0ca72b),
  [`4f9378f`](https://github.com/tsrx-org/tsrx/commit/4f9378f19a3a93d7f6a8a2255aa05b6c8a9234b7),
  [`c998033`](https://github.com/tsrx-org/tsrx/commit/c9980338c9aba587a1f3491e53f26c4d2b07e342)]:
  - @tsrx/core@0.13.0
  - @tsrx/typescript-plugin@0.7.19

## 0.7.18

### Patch Changes

- [#1543](https://github.com/tsrx-org/tsrx/pull/1543)
  [`828f628`](https://github.com/tsrx-org/tsrx/commit/828f628d7006d03cea8cc7e0512dfe503574bf6e)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The editor now shows
  `TSRX2008` for a `break` right in an `@switch` case on a line of its own on
  React, Preact, Vue and Hono, with TypeScript validation on or off: on the code
  before the `break`, such as the case's test, where Solid already showed it, also
  in an `@switch` with many cases. The editor's code leaves such a `break` out,
  and the `@switch`'s own mapping over it doesn't report diagnostics, so the
  language server put the error on code that doesn't map back to the source, and
  the editor dropped it, or in a larger `@switch` showed it on another case's
  code. When the editor would drop a compile error's range, or show it only on
  other code, the language server now looks for a place the editor shows it on:
  the tokens in the range that report it, its ends, or else the nearest code that
  reports it. A range the editor already showed on the error stays where it was.
  This also shows `TSRX2010` on an `@switch` used as a statement outside a
  template, as on the other directives, and moves a few errors the editor showed
  beside their code onto it, such as a rest parameter's `TS1014` onto its `...`,
  where TypeScript's own `TS1014` then stands for both.
- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.18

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
  [`890f4d8`](https://github.com/tsrx-org/tsrx/commit/890f4d82d6f2a36e0283d1986d12ff1c4748666d),
  [`b1d2761`](https://github.com/tsrx-org/tsrx/commit/b1d27612d59da3ab14ddd5898de7f6baa99ebaba),
  [`3eb6403`](https://github.com/tsrx-org/tsrx/commit/3eb640322526da59621d0d01fb3a415e322baf55),
  [`0a6939e`](https://github.com/tsrx-org/tsrx/commit/0a6939eab8f51695a77ff45f600dff54ed0d6fe1),
  [`4fd52c8`](https://github.com/tsrx-org/tsrx/commit/4fd52c8982d0ea85dbe53d3ead093e6f5dc3eb0a),
  [`5958301`](https://github.com/tsrx-org/tsrx/commit/5958301f33dc9968f5ffca972a1abdcab266a91b),
  [`0cbd22d`](https://github.com/tsrx-org/tsrx/commit/0cbd22d1e6fc17c77e3a85dd4afc3c23ce24b7ab),
  [`d8afb8e`](https://github.com/tsrx-org/tsrx/commit/d8afb8e37274cbecd95913141cf169f1a0bef563),
  [`24e698f`](https://github.com/tsrx-org/tsrx/commit/24e698f5cbb7b4706def61742ea9a1bdeb440a0a),
  [`067df6e`](https://github.com/tsrx-org/tsrx/commit/067df6e29a610d862df19fd381608ce0c0fd6ce9),
  [`83fd00e`](https://github.com/tsrx-org/tsrx/commit/83fd00ea9ee5dff7915d9912538fb86f36f52936),
  [`3331fc2`](https://github.com/tsrx-org/tsrx/commit/3331fc278e5e606a82cefdb956809a742cc23f74),
  [`b6905e4`](https://github.com/tsrx-org/tsrx/commit/b6905e474b9a0e158e96ec4b623e1f23aa7a8d87),
  [`9f1b43d`](https://github.com/tsrx-org/tsrx/commit/9f1b43d66c2d37e5f8ec2633c9ed22e1835943c8),
  [`ce368a8`](https://github.com/tsrx-org/tsrx/commit/ce368a82627a263eb49c0168a4e4b3a93c65fe82),
  [`142d459`](https://github.com/tsrx-org/tsrx/commit/142d459bf7805b8c7df049442f9ef5ccadd87d5a)]:
  - @tsrx/core@0.12.0
  - @tsrx/typescript-plugin@0.7.17

## 0.7.16

### Patch Changes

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
  - @tsrx/typescript-plugin@0.7.16

## 0.7.15

### Patch Changes

- Updated dependencies
  [[`e679ea7`](https://github.com/tsrx-org/tsrx/commit/e679ea723e75673a6b4c8224687ea3524344d31b)]:
  - @tsrx/core@0.10.0
  - @tsrx/typescript-plugin@0.7.15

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
  [[`835320d`](https://github.com/tsrx-org/tsrx/commit/835320d4a7660a7e382a166cb2a8c1188e064c98),
  [`835320d`](https://github.com/tsrx-org/tsrx/commit/835320d4a7660a7e382a166cb2a8c1188e064c98),
  [`e75d581`](https://github.com/tsrx-org/tsrx/commit/e75d581a055287586532f674edc110d7041f3d6c),
  [`b718942`](https://github.com/tsrx-org/tsrx/commit/b718942eb90fae98dcfcf6348dca5145bd354582),
  [`e65e512`](https://github.com/tsrx-org/tsrx/commit/e65e5125ae4c3fc46efd787ad6521a90283a484a),
  [`822c103`](https://github.com/tsrx-org/tsrx/commit/822c103329a33d8c5d6631baabe809a662725919),
  [`d4d97a3`](https://github.com/tsrx-org/tsrx/commit/d4d97a3caf776d9139b9da90c6c10f78db12c848),
  [`7c86de0`](https://github.com/tsrx-org/tsrx/commit/7c86de009883d959b0a006e6faf45d8ba15d93df)]:
  - @tsrx/typescript-plugin@0.7.14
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
  - @tsrx/typescript-plugin@0.7.13

## 0.7.12

### Patch Changes

- [#1466](https://github.com/tsrx-org/tsrx/pull/1466)
  [`6f2eaea`](https://github.com/tsrx-org/tsrx/commit/6f2eaea34119c9ccaf5af22608d8f66930e03c04)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The errors a `<style>`
  block's CSS analysis finds, such as `TSRX3011` for a misplaced `:global`, are
  now each reported on the CSS they are about, and all of them are: the compiler
  re-anchored the first one on the whole `<style>` element and dropped the rest.
  Outside collect mode the first in the source is thrown. A `// @tsrx-ignore`
  comment before the block still covers all of them. The language server shows an
  error that lies in a `<style>` body, these and `TSRX3012` (`@import`) or a CSS
  syntax error (`TSRX3013`) before the body's end, in the body's embedded CSS, so
  it lands on that CSS instead of on the opening tag's `>`.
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
  - @tsrx/typescript-plugin@0.7.12

## 0.7.11

### Patch Changes

- Updated dependencies
  [[`383edb2`](https://github.com/tsrx-org/tsrx/commit/383edb2c425132dcdfd2fb21f12f452ecc9ea031),
  [`2ad6122`](https://github.com/tsrx-org/tsrx/commit/2ad61220197b4bcb1d8fc5edfff22f004991b985)]:
  - @tsrx/core@0.7.1
  - @tsrx/typescript-plugin@0.7.11

## 0.7.10

### Patch Changes

- Updated dependencies
  [[`4d4c40e`](https://github.com/tsrx-org/tsrx/commit/4d4c40e54fbe83c47001234aad7679ef18f7fed7),
  [`ce4150b`](https://github.com/tsrx-org/tsrx/commit/ce4150b5e6adc18f336584877f8b4e70a902183c)]:
  - @tsrx/core@0.7.0
  - @tsrx/typescript-plugin@0.7.10

## 0.7.9

### Patch Changes

- Updated dependencies
  [[`c795641`](https://github.com/tsrx-org/tsrx/commit/c795641ae2677dde316f91dade4fa0131ab60a40),
  [`4137330`](https://github.com/tsrx-org/tsrx/commit/413733092ce7291b792c656ac30a7958ff3643d9)]:
  - @tsrx/core@0.6.9
  - @tsrx/typescript-plugin@0.7.9

## 0.7.8

### Patch Changes

- Updated dependencies
  [[`f86f19e`](https://github.com/tsrx-org/tsrx/commit/f86f19e3056d2aaae8ea3c7494effbba57b12a45),
  [`57de0fc`](https://github.com/tsrx-org/tsrx/commit/57de0fccba61bc6f9d93e4d7540e73d770fd50a3),
  [`7607d2b`](https://github.com/tsrx-org/tsrx/commit/7607d2b1bc87622b60aeefa4362669c76b8f87c9),
  [`2913244`](https://github.com/tsrx-org/tsrx/commit/291324419187552e6ab75b4567b425e04d85befc)]:
  - @tsrx/core@0.6.8
  - @tsrx/typescript-plugin@0.7.8

## 0.7.7

### Patch Changes

- Updated dependencies
  [[`1c05e13`](https://github.com/tsrx-org/tsrx/commit/1c05e13519bb63260ab00e385222c3a4ad5ade11),
  [`c610ad5`](https://github.com/tsrx-org/tsrx/commit/c610ad5133602eaf2e73b038dca6dc77def29bb1),
  [`cc100ea`](https://github.com/tsrx-org/tsrx/commit/cc100ea1da0b5ec9746af40184da8c0778d1036b),
  [`d9c2a14`](https://github.com/tsrx-org/tsrx/commit/d9c2a14eb0211dc932b164380509d21e1e4dff8b)]:
  - @tsrx/core@0.6.7
  - @tsrx/typescript-plugin@0.7.7

## 0.7.6

### Patch Changes

- Updated dependencies
  [[`981b167`](https://github.com/tsrx-org/tsrx/commit/981b1677af270e1b1665f17fb9358f2e260d4533),
  [`e0ba2b7`](https://github.com/tsrx-org/tsrx/commit/e0ba2b797fdd42a4770be2b486d8e92a03f71641)]:
  - @tsrx/core@0.6.6
  - @tsrx/typescript-plugin@0.7.6

## 0.7.5

### Patch Changes

- Updated dependencies
  [[`efee772`](https://github.com/tsrx-org/tsrx/commit/efee77286586a77c15ddcaf4294f4247ecb84d18),
  [`7e7fb73`](https://github.com/tsrx-org/tsrx/commit/7e7fb7361e62df0368dca7444c20b7a20b312a57),
  [`b274983`](https://github.com/tsrx-org/tsrx/commit/b274983a48d0a9d08724b98e51d18e9ac797827b),
  [`c4e6c8f`](https://github.com/tsrx-org/tsrx/commit/c4e6c8f0c1be4b82de6f86ce501f0b31c1245304),
  [`a3328f9`](https://github.com/tsrx-org/tsrx/commit/a3328f90581dfd159ef9c79cbb1f790ee7b009a3)]:
  - @tsrx/core@0.6.5
  - @tsrx/typescript-plugin@0.7.5

## 0.7.4

### Patch Changes

- Updated dependencies
  [[`bd00fda`](https://github.com/tsrx-org/tsrx/commit/bd00fda786d00d3cd3d10208b8deba6139ac8dea),
  [`2553f96`](https://github.com/tsrx-org/tsrx/commit/2553f968fecff3456ffbc7c5363a8847c7492417),
  [`4500db9`](https://github.com/tsrx-org/tsrx/commit/4500db9b8b23a995f24390729632f11d759859df)]:
  - @tsrx/core@0.6.4
  - @tsrx/typescript-plugin@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies
  [[`f50dd3e`](https://github.com/tsrx-org/tsrx/commit/f50dd3ed94cc659ff733c82b66e148357d9b1a35)]:
  - @tsrx/core@0.6.3
  - @tsrx/typescript-plugin@0.7.3

## 0.7.2

### Patch Changes

- Updated dependencies
  [[`d219afc`](https://github.com/tsrx-org/tsrx/commit/d219afc59b8a9dfe5c43d7a0dde75c14ff2a6049)]:
  - @tsrx/core@0.6.2
  - @tsrx/typescript-plugin@0.7.2

## 0.7.1

### Patch Changes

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
  [`f23ebb0`](https://github.com/tsrx-org/tsrx/commit/f23ebb0e1da477f396d6ea74a134d1c0a01531f5),
  [`a0e9a7a`](https://github.com/tsrx-org/tsrx/commit/a0e9a7a85a2f478fa63b05f085c9952a1fe317b4),
  [`10059ac`](https://github.com/tsrx-org/tsrx/commit/10059ac90e00ab4dbeb6aa26dc96de5b2795672a),
  [`2015571`](https://github.com/tsrx-org/tsrx/commit/20155718ffe8c8d445dd93729168d8a888a5e7bb),
  [`fb920eb`](https://github.com/tsrx-org/tsrx/commit/fb920eb190d03ee81dc4b2b2ee57cddc93333429),
  [`a0f7749`](https://github.com/tsrx-org/tsrx/commit/a0f77497f4370b2ff04412b35f8b3f0a0c0748a8)]:
  - @tsrx/core@0.6.1
  - @tsrx/typescript-plugin@0.7.1

## 0.7.0

### Patch Changes

- [#1110](https://github.com/tsrx-org/tsrx/pull/1110)
  [`1cf3c47`](https://github.com/tsrx-org/tsrx/commit/1cf3c47c2869a67797306655eae9ee2e4972d944)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The TSRX language
  server no longer floods the VS Code extension host with file events in a large
  workspace ([#1084](https://github.com/tsrx-org/tsrx/issues/1084)). It watched
  every TypeScript, JavaScript and JSON file, `node_modules` included, and
  vscode-languageclient holds file events until none has arrived for 250 ms, so
  dev servers that write files all the time grew that queue without limit. Beside
  the editor's TypeScript (the `plugin` and `native` backends), the server now
  watches only `.tsrx` files, JSON files, lockfiles and the files package managers
  write at the end of an install. The extension no longer sends events from
  `node_modules` or a framework build directory (`.next`, `.nuxt`, `.output`,
  `.svelte-kit`, `.turbo`, `.vercel`), except TypeScript configs and the files
  that show an install finished. A `package.json` in those directories, such as
  the one Vite writes in `node_modules/.vite/deps`, no longer restarts the server.
  An install still does, also when `git pull` changed the lockfile before it:
  through the install markers (`node_modules/.modules.yaml`, `.package-lock.json`,
  `.yarn-state.yml`, `.yarn-integrity`) and the `package.json` of each package
  installed directly in `node_modules`. A restart waits until package files have
  stopped changing for a second, and at most ten seconds.

- [#1272](https://github.com/tsrx-org/tsrx/pull/1272)
  [`dd71454`](https://github.com/tsrx-org/tsrx/commit/dd71454b49d48fc83b7f014eade9e93b48c17818)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Code folding now works
  in `.tsrx` files. The language server answers `textDocument/foldingRange` with
  folds computed from the TSRX source, the way TypeScript folds TSX: functions,
  class `static` blocks and other blocks, `@{ ... }` bodies, each `@if`, `@for`,
  `@switch` and `@try` body and its `@else`, `@empty`, `@case`, `@default`,
  `@catch` and `@pending` clauses, multi-line elements, attribute lists and
  `<style>` blocks, objects, arrays, multi-line calls, template strings, groups of
  imports, import attributes, comments and `// #region` markers, plus the CSS
  rules inside `<style>`. While a file does not parse, folds follow indentation
  and region markers.

  Before, VS Code showed no folds at all in `.tsrx` files, with TypeScript 5.9, 6
  or 7: TypeScript returned none for them, which also turned off VS Code's folding
  by indentation, and the server only folded CSS rules in `<style>`.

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

- [#1298](https://github.com/tsrx-org/tsrx/pull/1298)
  [`1e58a65`](https://github.com/tsrx-org/tsrx/commit/1e58a65f2be6ff7d3aee1f4bff521d172b997159)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Each unclosed tag's
  TSRX1001 is now reported on its own tag, not all of them at the token that ends
  the template. In `<main><section>`, the editor and TypeScript 7's
  `tsc --runExternalCode` show one error on `main` and one on `section`. Before,
  the editor showed both on the `>` of `<section>`, and TypeScript 7 showed both
  at the `}`. At module level or inside a closed parent, they show an unclosed
  `<style>` or `<script>` on its opening tag.

  The change is to collected errors, so `@tsrx/prettier-plugin` and
  `@tsrx/eslint-parser`, which report the first one, now report an unclosed
  element or fragment at the tag as well: `const y = <div>` is reported at `1:12`,
  where Prettier's `typescript` parser reports it, and no longer at `2:1`. A
  collected error's `raisedAt` doesn't move, except at the end of the file, where
  it's now one past the input. A strict compile, the one builds run, throws the
  same error at the same place as before.

  A `<>` has no mapping in the editor's code, in a template or not, so the
  language server shows an unclosed one on the nearest code it can. That's its
  first child when the child has a mapping, as in `<><div>` and `<>{1}`, and
  otherwise the code before it, as with `<>` and `<>hello`. TypeScript 7 shows it
  on the `<>`.

  On the TypeScript 7 language server, an unclosed tag hides what it hid before:
  TypeScript's errors in whatever holds the place the parser stopped, until the
  tag is closed. That's usually the enclosing function, and it can be a namespace,
  block, object or class, along with any component inside it. A tag that runs to
  the end of the file has nothing holding that place, so it hides errors only on
  its own name: `export const y = <Missing>` no longer repeats TS2304 beside the
  TSRX1001, and `@{` components after it at the top level keep their errors. An
  unclosed `<style>` or `<script>` stops at its body, which it hides. A plain
  `{ }` function after such a tag is still a parse error in the file.

  An error's anchor, the mapping for a token that isn't in the generated code, now
  stays on its generated line. It can still sit on other code on that line.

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
  [`180067b`](https://github.com/tsrx-org/tsrx/commit/180067b45544efd9638df0d981a05327e7f78a58),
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
  [`d34a9d3`](https://github.com/tsrx-org/tsrx/commit/d34a9d3b5da40a1d0efd34d89e85acc8cc72e839),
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
  [`b7b73e5`](https://github.com/tsrx-org/tsrx/commit/b7b73e566a458e4977ea52210627554d1b8bce07),
  [`407f8ca`](https://github.com/tsrx-org/tsrx/commit/407f8cac8cd746698551f737b813850933b23c30),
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
  - @tsrx/typescript-plugin@0.7.0

## 0.6.3

### Patch Changes

- [#1041](https://github.com/tsrx-org/tsrx/pull/1041)
  [`defb663`](https://github.com/tsrx-org/tsrx/commit/defb6639445c76f617a2a080d8d0d00928962fe1)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Closing tags no longer add a
  second closing tag to an element that already has one. Before, typing the `>` of
  `<div class="card">` again inserted `</div>` when the element's `</div>` was
  further on, for example on a later line below its children. The server now
  checks the parsed element, like TypeScript does, and inserts a closing tag only
  when the element has none. For `<style>` and `<script>`, only a closing tag
  right after the cursor counts, as before.

- [#1043](https://github.com/tsrx-org/tsrx/pull/1043)
  [`3322cec`](https://github.com/tsrx-org/tsrx/commit/3322ceca85280c493625e58e92b987bbb3925249)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Closing tags no longer add a
  second `</style>` or `</script>` to an element that already has one. Before,
  typing the `>` of `<style>` again inserted `</style>` when the element's
  `</style>` was further on, for example on a later line below its CSS. A new
  `<style>` or `<script>` still gets its closing tag, also when a style block or
  script further on in the file has its own.
- Updated dependencies
  [[`0a967fc`](https://github.com/tsrx-org/tsrx/commit/0a967fcc3df20b9e9e22921ca90d604dd93cf7ec),
  [`5d7314a`](https://github.com/tsrx-org/tsrx/commit/5d7314a0615d1dfcf5ba36cf832d7b4b656885e8),
  [`a420dd1`](https://github.com/tsrx-org/tsrx/commit/a420dd1bd2e3fe7d03d4e93eb666d7d070e7bdb5),
  [`5ce0b5f`](https://github.com/tsrx-org/tsrx/commit/5ce0b5fdff3f86abf578a685869d63b8dfb61f60)]:
  - @tsrx/core@0.5.5
  - @tsrx/typescript-plugin@0.6.3

## 0.6.2

### Patch Changes

- [#1031](https://github.com/tsrx-org/tsrx/pull/1031)
  [`e806335`](https://github.com/tsrx-org/tsrx/commit/e806335fc4ab663c7746e5e946cec72761db7659)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Closing tags now keep a `$`
  in the tag name. In VS Code with TypeScript 7, typing `<$Foo>` inserted `</>`,
  and `<ui.$Item>` inserted `</ui.>`. Now they insert `</$Foo>` and `</ui.$Item>`.
  The closing tag goes to VS Code as a snippet, and in a snippet `$Foo` is a
  variable that VS Code replaces with nothing. The server now escapes the closing
  tag.

  Closing tags in all editors also keep a `$` or a non-ASCII letter after the
  first character of the tag name. Before, `<Foo$Bar>` got `</Foo>`, `<ui.$Item>`
  got `</ui.>` and `<Café>` got `</Caf>`.

- [#1020](https://github.com/tsrx-org/tsrx/pull/1020)
  [`87c8835`](https://github.com/tsrx-org/tsrx/commit/87c88350c4e3d0f5b6ecc1ce60a31a957fa565ac)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Tags now close in editors
  other than VS Code. When you type the `>` that ends an opening tag, the server
  answers on-type formatting (`textDocument/onTypeFormatting`) with the closing
  tag: `<div>` becomes `<div></div>`. Zed 1.17 or newer, Neovim and JetBrains IDEs
  keep the cursor between the tags. Before, only VS Code closed tags, and on-type
  formatting for `>` returned nothing.

  To turn closing tags off, set `tsrx.autoClosingTags.enabled` to `false`. An
  editor that closes tags another way sets the new `closeTagsOnType`
  initialization option to `false`. The server then offers no on-type formatting.
  The VS Code extension does this.

  On the classic backend, the server no longer offers on-type formatting for `;`,
  `}` and new lines. For `.tsrx` files, it returned nothing.

- [#1015](https://github.com/tsrx-org/tsrx/pull/1015)
  [`495323e`](https://github.com/tsrx-org/tsrx/commit/495323ee83e9a454e59e5b2a2b3d53e76e5d9588)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The `typescript.tsdk` startup
  option now also accepts the `typescript` package folder, such as
  `/path/to/node_modules/typescript`, not only its `lib` folder. Before, the
  server ignored the package folder without a message.

  When the option names a folder that does not contain TypeScript, for example a
  wrong path, the server now shows a warning. The warning names the folder, says
  which TypeScript the server uses instead, and says how to set the option.
  Before, the server showed nothing.

  The warnings for no TypeScript and for TypeScript 7 now use shorter, plainer
  sentences. They first say which features do not work, then why, then what to do.

- Updated dependencies
  [[`885adfb`](https://github.com/tsrx-org/tsrx/commit/885adfb87ddf6907d46e8a98267bdfdad5103d76),
  [`87dda2d`](https://github.com/tsrx-org/tsrx/commit/87dda2d5c8d6154ffe32e7494aaadfc8ac7a27aa),
  [`d2f42e8`](https://github.com/tsrx-org/tsrx/commit/d2f42e8e8403c1653c2928ac7b92c71ee04b9e42),
  [`7accf3c`](https://github.com/tsrx-org/tsrx/commit/7accf3c7fb0d56288827c1804a2d2c1fd1120bff)]:
  - @tsrx/core@0.5.4
  - @tsrx/typescript-plugin@0.6.2

## 0.6.1

### Patch Changes

- [#999](https://github.com/tsrx-org/tsrx/pull/999)
  [`72eb4ab`](https://github.com/tsrx-org/tsrx/commit/72eb4ab3206870b0e3592431c998f60aa434a79e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - When a `package.json` or a
  lockfile changes, VS Code no longer shows "Client TSRX Language Server:
  connection to server is erroring. Cannot call write after a stream was
  destroyed". The language server restarts to load the TSRX compiler again.
  Before, it exited by itself, and VS Code's next message to it failed. Now an
  editor that sets the new `restartNotification` initialization option gets a
  `tsrx/restartServer` notification and restarts the server itself. The VS Code
  extension sets it. Other editors see the same exit as before.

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

- Updated dependencies
  [[`4c627a3`](https://github.com/tsrx-org/tsrx/commit/4c627a3368e0b2b84ff778c88b9eb34cedb2d6b4)]:
  - @tsrx/typescript-plugin@0.6.1

## 0.6.0

### Minor Changes

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add a `native` TypeScript
  backend mode (`--typescript-backend=native` or the `typescriptBackend`
  initialization option) that leaves every TypeScript feature for `.tsrx` files to
  TypeScript 7 and `@tsrx/content-mapper`, serving only TSRX snippets, CSS,
  document symbols, auto-insert, CSS-class hover and definition, and keyword
  highlights; `volar-service-typescript` is loaded lazily and only on the classic
  backend. Migration and rollback steps, the compatibility matrix against the
  classic path, and benchmarks are in `packages/content-mapper/ROLLOUT.md`,
  `COMPATIBILITY.md` and `BENCHMARKS.md`. On the classic backend the new
  Volar-style `typescript.tsdk` initialization option names the TypeScript
  installation to host (the `lib` directory containing `typescript.js`); without
  it the server keeps loading the `typescript` package next to it. A third mode,
  `plugin` (`--typescript-backend=plugin`), is the slim native set plus TSRX
  compile-error diagnostics, for editors whose own tsserver serves `.tsrx` files
  through `@tsrx/typescript-plugin`. The component-function snippet is no longer
  listed twice in completions.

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
  Thanks [@leonidaz](https://github.com/leonidaz)! - The TSRX language server now
  formats `.tsrx` files (`textDocument/formatting`, and
  `textDocument/rangeFormatting` for Format Selection and format on paste) with
  the project's own `prettier` and `@tsrx/prettier-plugin`, on every backend and
  in every editor that formats through it. It adds the plugin and the `tsrx`
  parser itself, so a `.tsrx` file formats even when the Prettier config does not
  list the plugin, and it applies the project's Prettier config, `.editorconfig`
  and `.prettierignore`, so the editor gives the same result as the `prettier`
  command. When a package is missing, or Prettier is older than 3.6, the server
  returns no edits and shows a message once per project with the install command
  for the project's package manager (from the nearest lockfile: pnpm, Yarn, Bun or
  npm). `tsrx.format.enable: false` turns formatting off.

  The VS Code extension makes TSRX the default formatter for `.tsrx` files through
  `configurationDefaults`, so the Prettier extension is no longer needed. It no
  longer writes `prettier.documentSelectors` and
  `"[tsrx]": { "editor.defaultFormatter": "esbenp.prettier-vscode" }` into the
  user settings on every start. That write replaced the whole `[tsrx]` block and
  the whole selector list each time. Settings that older versions wrote stay until
  you remove them, and while they stay, the Prettier extension formats `.tsrx`
  files. The unused `tsrx.preferences.preferTypeOnlyAutoImports` setting is
  removed.

- Updated dependencies
  [[`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`5abd474`](https://github.com/tsrx-org/tsrx/commit/5abd474b108bdd780cece1e88e02ccfec265aad4),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`f518cb9`](https://github.com/tsrx-org/tsrx/commit/f518cb91a120e8a368cece21efbc954135f99dfe)]:
  - @tsrx/core@0.5.3
  - @tsrx/typescript-plugin@0.6.0

## 0.5.2

### Patch Changes

- Updated dependencies
  [[`a836f17`](https://github.com/tsrx-org/tsrx/commit/a836f1730d868f4a06b6de019d5c6ff1112db34e)]:
  - @tsrx/core@0.5.2
  - @tsrx/typescript-plugin@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies
  [[`b213995`](https://github.com/tsrx-org/tsrx/commit/b213995b75c1c294d76efc20445e450b3b876eb7)]:
  - @tsrx/core@0.5.1
  - @tsrx/typescript-plugin@0.5.1

## 0.5.0

### Patch Changes

- [#958](https://github.com/tsrx-org/tsrx/pull/958)
  [`4d47d02`](https://github.com/tsrx-org/tsrx/commit/4d47d02cbba41980a6a17ffb43436cae622377cf)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Show each mistake once in the
  editor ([#946](https://github.com/tsrx-org/tsrx/issues/946)). The parser
  collects some mistakes that TypeScript's parser accepts, such as a rest
  element's default or a redeclared `let`, and TypeScript reported them again from
  the virtual code. When TypeScript reports the same code at the same place, the
  editor now shows only TypeScript's diagnostic, which has TypeScript's message
  and quick fixes. A mistake TypeScript doesn't report there, or any mistake while
  TypeScript validation is off, still comes from TSRX.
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
  - @tsrx/typescript-plugin@0.5.0

## 0.4.12

### Patch Changes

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
  - @tsrx/typescript-plugin@0.4.12

## 0.4.11

### Patch Changes

- Updated dependencies
  [[`ca86115`](https://github.com/tsrx-org/tsrx/commit/ca86115f91e9aec052bff27809b7439fd6fa7dbd),
  [`06a9c5c`](https://github.com/tsrx-org/tsrx/commit/06a9c5c699961c7ac1def5196229cc65704f358d)]:
  - @tsrx/core@0.3.3
  - @tsrx/typescript-plugin@0.4.11

## 0.4.10

### Patch Changes

- Updated dependencies
  [[`c426225`](https://github.com/tsrx-org/tsrx/commit/c42622548a877bc5a1d2741c96534447679f2ae5)]:
  - @tsrx/core@0.3.2
  - @tsrx/typescript-plugin@0.4.10

## 0.4.9

### Patch Changes

- Updated dependencies
  [[`b12105e`](https://github.com/tsrx-org/tsrx/commit/b12105e60a077559e55f59940cb25c0dd73eda8a)]:
  - @tsrx/core@0.3.1
  - @tsrx/typescript-plugin@0.4.9

## 0.4.8

### Patch Changes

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
  - @tsrx/typescript-plugin@0.4.8

## 0.4.7

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.4.7

## 0.4.6

### Patch Changes

- Updated dependencies
  [[`bfb0373`](https://github.com/tsrx-org/tsrx/commit/bfb037311255466297af01fb17bfaa262de8dd00)]:
  - @tsrx/typescript-plugin@0.4.6
  - @tsrx/core@0.2.4

## 0.4.5

### Patch Changes

- Updated dependencies
  [[`ba0be2d`](https://github.com/tsrx-org/tsrx/commit/ba0be2dd06c7b707912a067c20e276c4428a905b)]:
  - @tsrx/core@0.2.3
  - @tsrx/typescript-plugin@0.4.5

## 0.4.4

### Patch Changes

- Updated dependencies
  [[`0e3f36f`](https://github.com/tsrx-org/tsrx/commit/0e3f36fb824e3fa7a74f3464b24a36679052872d)]:
  - @tsrx/typescript-plugin@0.4.4

## 0.4.3

### Patch Changes

- Updated dependencies
  [[`2d053f4`](https://github.com/tsrx-org/tsrx/commit/2d053f421f09c5c4936d8866bbeb44b924411dbb)]:
  - @tsrx/core@0.2.2
  - @tsrx/typescript-plugin@0.4.3

## 0.4.2

### Patch Changes

- Updated dependencies
  [[`33d6093`](https://github.com/tsrx-org/tsrx/commit/33d60939c720d7d0bb8ab03790486a4c033dde96)]:
  - @tsrx/core@0.2.1
  - @tsrx/typescript-plugin@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies
  [[`f1c2828`](https://github.com/tsrx-org/tsrx/commit/f1c2828b2747b705b02a25f789055c36ead1fd20)]:
  - @tsrx/typescript-plugin@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
  [[`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`79c1359`](https://github.com/tsrx-org/tsrx/commit/79c1359650d7e74914e818bbf179b6a41d06370c)]:
  - @tsrx/core@0.2.0
  - @tsrx/typescript-plugin@0.4.0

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
  - @tsrx/core@0.1.71
  - @tsrx/typescript-plugin@0.3.138

## 0.3.137

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.137

## 0.3.136

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.70
  - @tsrx/typescript-plugin@0.3.136

## 0.3.135

### Patch Changes

- Updated dependencies
  [[`ebba2e4`](https://github.com/tsrx-org/tsrx/commit/ebba2e4a249860242b9a25bccd2c2607c623a288)]:
  - @tsrx/core@0.1.69
  - @tsrx/typescript-plugin@0.3.135

## 0.3.134

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.68
  - @tsrx/typescript-plugin@0.3.134

## 0.3.133

### Patch Changes

- Updated dependencies
  [[`5369440`](https://github.com/tsrx-org/tsrx/commit/53694402cbc21c4195c201a4e4a70d32e212a9c2)]:
  - @tsrx/core@0.1.67
  - @tsrx/typescript-plugin@0.3.133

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

- [#71](https://github.com/tsrx-org/tsrx/pull/71)
  [`8f5d3f0`](https://github.com/tsrx-org/tsrx/commit/8f5d3f0ac3ddc2454a5e3051e5b3cfd1dc797022)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Recover an unclosed `<style>`
  or `<script>` in loose (editor) mode instead of failing the whole file. Inside a
  template the body runs up to the next tag start, so partial CSS reaches the
  loose CSS parser, which no longer throws on it, and the siblings after it keep
  their token mappings. Closing-tag auto-insert now keys off the typed `>` itself,
  so it works for `<style apply={…}>` without the fatal-compile fallback.

- Updated dependencies
  [[`b11381d`](https://github.com/tsrx-org/tsrx/commit/b11381dc10e71e2dae176c6477c4a79113a5bede),
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c),
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c),
  [`8f5d3f0`](https://github.com/tsrx-org/tsrx/commit/8f5d3f0ac3ddc2454a5e3051e5b3cfd1dc797022),
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c)]:
  - @tsrx/core@0.1.66
  - @tsrx/typescript-plugin@0.3.132

## 0.3.131

### Patch Changes

- [#54](https://github.com/tsrx-org/tsrx/pull/54)
  [`0023a55`](https://github.com/tsrx-org/tsrx/commit/0023a55f9fb8394c8af44d9623a5c978d7cb39d0)
  Thanks [@brenelz](https://github.com/brenelz)! - Fix the language server
  dropping the ES standard library when a project's `tsconfig.json` omits `lib`.
  Omitted library configuration is now left unset so TypeScript selects the
  target's default library through the active language-service host, while
  explicit `lib: []` and `noLib` configurations retain their intended semantics.

- Updated dependencies
  [[`0023a55`](https://github.com/tsrx-org/tsrx/commit/0023a55f9fb8394c8af44d9623a5c978d7cb39d0)]:
  - @tsrx/typescript-plugin@0.3.131

## 0.3.130

### Patch Changes

- Updated dependencies []:
  - @tsrx/core@0.1.65
  - @tsrx/typescript-plugin@0.3.130

## 0.3.129

### Patch Changes

- Updated dependencies
  [[`d22e79e`](https://github.com/tsrx-org/tsrx/commit/d22e79e1142c1ce55b893c56e20451ab0401be92),
  [`c21eb24`](https://github.com/tsrx-org/tsrx/commit/c21eb242086efb49bfb39f3013d533c22cb748de),
  [`09e6adf`](https://github.com/tsrx-org/tsrx/commit/09e6adfa932838c6542b2205846536dd98cbb889),
  [`e1a610a`](https://github.com/tsrx-org/tsrx/commit/e1a610ab16aeda0b6d6d98454609273bb3edc1e8),
  [`d23290e`](https://github.com/tsrx-org/tsrx/commit/d23290e3aba3ed52e620571e26180bb8561f0fd1)]:
  - @tsrx/core@0.1.64
  - @tsrx/typescript-plugin@0.3.129

## 0.3.128

### Patch Changes

- Updated dependencies
  [[`decbe8f`](https://github.com/tsrx-org/tsrx/commit/decbe8fe82a1403e41a6dc020840c61aae719f13),
  [`cab7e94`](https://github.com/tsrx-org/tsrx/commit/cab7e94e000801d951b44cc1258e64d87f10e742)]:
  - @tsrx/core@0.1.63
  - @tsrx/typescript-plugin@0.3.128

## 0.3.127

### Patch Changes

- Updated dependencies
  [[`6c34d7d`](https://github.com/tsrx-org/tsrx/commit/6c34d7d44dc5bc12b76f0b4687357419fa9c4190)]:
  - @tsrx/core@0.1.62
  - @tsrx/typescript-plugin@0.3.127

## 0.3.126

### Patch Changes

- [`16a87b2`](https://github.com/tsrx-org/tsrx/commit/16a87b205dc75ce20aa06a1706b603bc4ebb9bcd)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Remove deprecated
  Ripple-named compatibility aliases from the target-neutral compiler and language
  tooling. Ripple remains supported as an explicitly detected compiler target with
  target-gated runtime completions.
- Updated dependencies
  [[`16a87b2`](https://github.com/tsrx-org/tsrx/commit/16a87b205dc75ce20aa06a1706b603bc4ebb9bcd)]:
  - @tsrx/core@0.1.61
  - @tsrx/typescript-plugin@0.3.126

## 0.3.125

### Patch Changes

- Publish an npm-compatible manifest with resolved workspace and catalog
  dependency ranges.

## 0.3.124

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.124

## 0.3.123

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.123

## 0.3.122

### Patch Changes

- Updated dependencies
  [[`481d934`](https://github.com/Ripple-TS/ripple/commit/481d934aa17a275aa588d945b4c65b421076f89c)]:
  - @tsrx/core@0.1.60
  - @tsrx/typescript-plugin@0.3.122

## 0.3.121

### Patch Changes

- Updated dependencies
  [[`4fea7fc`](https://github.com/Ripple-TS/ripple/commit/4fea7fc9a1277abe47a5b5c67eeda2e253c9e6d5),
  [`2aa2b6f`](https://github.com/Ripple-TS/ripple/commit/2aa2b6f4beff43b61badd1fb7d11433e9e4f52b3),
  [`6d3417e`](https://github.com/Ripple-TS/ripple/commit/6d3417eb3852a9f0085b273f07079a3b12323712)]:
  - @tsrx/core@0.1.59
  - @tsrx/typescript-plugin@0.3.121

## 0.3.120

### Patch Changes

- Updated dependencies
  [[`10c6c3d`](https://github.com/Ripple-TS/ripple/commit/10c6c3df0f5dfccf9be34c556afee1c87c678bde)]:
  - @tsrx/core@0.1.58
  - @tsrx/typescript-plugin@0.3.120

## 0.3.119

### Patch Changes

- Updated dependencies
  [[`2e65731`](https://github.com/Ripple-TS/ripple/commit/2e657313feb272ef7c32510f8e2aa3de1b53ccb3)]:
  - @tsrx/core@0.1.57
  - @tsrx/typescript-plugin@0.3.119

## 0.3.118

### Patch Changes

- Updated dependencies
  [[`f03a5af`](https://github.com/Ripple-TS/ripple/commit/f03a5af4c455135767a959f6b45eb3ddb7fadd8f)]:
  - @tsrx/core@0.1.56
  - @tsrx/typescript-plugin@0.3.118

## 0.3.117

### Patch Changes

- Updated dependencies
  [[`9b654b2`](https://github.com/Ripple-TS/ripple/commit/9b654b29339c14e79f8377491946c1419417a002),
  [`5e4b38e`](https://github.com/Ripple-TS/ripple/commit/5e4b38ec26c8268b60e3ca4319eb37f8a07b3078),
  [`7136920`](https://github.com/Ripple-TS/ripple/commit/7136920028537f336c9404493d8c9fde80105408),
  [`cd97962`](https://github.com/Ripple-TS/ripple/commit/cd97962752b42ac12b66dc98f0489f3918d63dba)]:
  - @tsrx/core@0.1.55
  - @tsrx/typescript-plugin@0.3.117

## 0.3.116

### Patch Changes

- Updated dependencies
  [[`d85f9f3`](https://github.com/Ripple-TS/ripple/commit/d85f9f3a8a4f8ed8f77ce54f87fa4387d586884c)]:
  - @tsrx/core@0.1.54
  - @tsrx/typescript-plugin@0.3.116

## 0.3.115

### Patch Changes

- Updated dependencies
  [[`7eaf6e8`](https://github.com/Ripple-TS/ripple/commit/7eaf6e8b21f83b73845b8bcd6bc50cc9f8886871)]:
  - @tsrx/core@0.1.53
  - @tsrx/typescript-plugin@0.3.115

## 0.3.114

### Patch Changes

- Updated dependencies
  [[`7ec87d9`](https://github.com/Ripple-TS/ripple/commit/7ec87d910c62e39e0dc95c80daace036cc6f041c)]:
  - @tsrx/core@0.1.52
  - @tsrx/typescript-plugin@0.3.114

## 0.3.113

### Patch Changes

- Updated dependencies
  [[`6404d3c`](https://github.com/Ripple-TS/ripple/commit/6404d3cc679fde2eb83ec85c9cd98b653f3f2fed),
  [`6025176`](https://github.com/Ripple-TS/ripple/commit/6025176000cafa50d924add8e9a878fe37c0c22b),
  [`7ad580e`](https://github.com/Ripple-TS/ripple/commit/7ad580efd24b338b4774add06afdcdd8876c954c),
  [`6eaa2f3`](https://github.com/Ripple-TS/ripple/commit/6eaa2f3e6cd18973d57df06eae770313dd061a1a),
  [`9ffd4ba`](https://github.com/Ripple-TS/ripple/commit/9ffd4ba3e5982acb79a02efe0379abdc14c092a1)]:
  - @tsrx/core@0.1.51
  - @tsrx/typescript-plugin@0.3.113

## 0.3.112

### Patch Changes

- Updated dependencies
  [[`98cc95c`](https://github.com/Ripple-TS/ripple/commit/98cc95ce2af7edcb9637ff56072bbeda5b837a30)]:
  - @tsrx/core@0.1.50
  - @tsrx/typescript-plugin@0.3.112

## 0.3.111

### Patch Changes

- Updated dependencies
  [[`979b230`](https://github.com/Ripple-TS/ripple/commit/979b2303a98cc85669c899bd3aff757f72a1e7c8)]:
  - @tsrx/core@0.1.49
  - @tsrx/typescript-plugin@0.3.111

## 0.3.110

### Patch Changes

- Updated dependencies
  [[`81859da`](https://github.com/Ripple-TS/ripple/commit/81859da03464b8865304c70ea2b8b1245018af2c)]:
  - @tsrx/core@0.1.48
  - @tsrx/typescript-plugin@0.3.110

## 0.3.109

### Patch Changes

- Updated dependencies
  [[`302dc74`](https://github.com/Ripple-TS/ripple/commit/302dc74143f4143ec7136c036510d258a7866c8a)]:
  - @tsrx/core@0.1.47
  - @tsrx/typescript-plugin@0.3.109

## 0.3.108

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.108

## 0.3.107

### Patch Changes

- Updated dependencies
  [[`21a43da`](https://github.com/Ripple-TS/ripple/commit/21a43da09713f28c5d2ae73633e5ca56e4cd8d1f)]:
  - @tsrx/core@0.1.46
  - @tsrx/typescript-plugin@0.3.107

## 0.3.106

### Patch Changes

- Updated dependencies
  [[`e9e122f`](https://github.com/Ripple-TS/ripple/commit/e9e122f8620c4b52671b294364a12a65091e0c98)]:
  - @tsrx/core@0.1.45
  - @tsrx/typescript-plugin@0.3.106

## 0.3.105

### Patch Changes

- [#1365](https://github.com/Ripple-TS/ripple/pull/1365)
  [`8c7ffb6`](https://github.com/Ripple-TS/ripple/commit/8c7ffb6cdbd81f8c730a9467806b03462b009800)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Reload Volar projects for
  nested and shared TypeScript config changes, restart the language server when
  package state can replace the ESM compiler graph, and refresh cached type
  definitions when they change.

- Updated dependencies
  [[`8c7ffb6`](https://github.com/Ripple-TS/ripple/commit/8c7ffb6cdbd81f8c730a9467806b03462b009800),
  [`8ed16ac`](https://github.com/Ripple-TS/ripple/commit/8ed16ac57a3fa30c0d0ec81729dd2d64df0e6f1b)]:
  - @tsrx/typescript-plugin@0.3.105

## 0.3.104

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.104

## 0.3.103

### Patch Changes

- Updated dependencies
  [[`c66215d`](https://github.com/Ripple-TS/ripple/commit/c66215dbd13313a45bc799d5643d2599b3d70d85)]:
  - @tsrx/core@0.1.44
  - @tsrx/typescript-plugin@0.3.103

## 0.3.102

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.102

## 0.3.101

### Patch Changes

- Updated dependencies
  [[`73f7eb4`](https://github.com/Ripple-TS/ripple/commit/73f7eb457dd9cc37364ba49b2ddfd56995fd07b0)]:
  - @tsrx/core@0.1.43
  - @tsrx/typescript-plugin@0.3.101

## 0.3.100

### Patch Changes

- Updated dependencies
  [[`b36ec19`](https://github.com/Ripple-TS/ripple/commit/b36ec1930764f447585a6c31c17bc63b3596511a)]:
  - @tsrx/core@0.1.42
  - @tsrx/typescript-plugin@0.3.100

## 0.3.99

### Patch Changes

- Updated dependencies
  [[`5f5726d`](https://github.com/Ripple-TS/ripple/commit/5f5726d164926f480454143895bf035c9c30929b)]:
  - @tsrx/core@0.1.41
  - @tsrx/typescript-plugin@0.3.99

## 0.3.98

### Patch Changes

- Updated dependencies
  [[`4fe5134`](https://github.com/Ripple-TS/ripple/commit/4fe5134732d7a222425cf73a1d31b815384e9202)]:
  - @tsrx/typescript-plugin@0.3.98

## 0.3.97

### Patch Changes

- Updated dependencies
  [[`586c6df`](https://github.com/Ripple-TS/ripple/commit/586c6df1dfe52f098d6b48fd94414f69d5e2020d)]:
  - @tsrx/core@0.1.40
  - @tsrx/typescript-plugin@0.3.97

## 0.3.96

### Patch Changes

- Updated dependencies
  [[`09efc09`](https://github.com/Ripple-TS/ripple/commit/09efc09d5149b8ffe9b6334c48ea6b2b4a1795dc)]:
  - @tsrx/core@0.1.39
  - @tsrx/typescript-plugin@0.3.96

## 0.3.95

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.95

## 0.3.94

### Patch Changes

- Updated dependencies
  [[`78502e4`](https://github.com/Ripple-TS/ripple/commit/78502e46929df2165d288dbb2483f48e9254ef35)]:
  - @tsrx/core@0.1.38
  - @tsrx/typescript-plugin@0.3.94

## 0.3.93

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.93

## 0.3.92

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.92

## 0.3.91

### Patch Changes

- Updated dependencies
  [[`a109586`](https://github.com/Ripple-TS/ripple/commit/a109586774227b4026ffbd813a956e231edb1005)]:
  - @tsrx/core@0.1.37
  - @tsrx/typescript-plugin@0.3.91

## 0.3.90

### Patch Changes

- Updated dependencies
  [[`1925074`](https://github.com/Ripple-TS/ripple/commit/1925074254de0e61c8578cba136c50ea8f89cd35)]:
  - @tsrx/core@0.1.36
  - @tsrx/typescript-plugin@0.3.90

## 0.3.89

### Patch Changes

- Updated dependencies
  [[`51eed86`](https://github.com/Ripple-TS/ripple/commit/51eed869b7ea26b5554893c9f8dd363f2d2121bc)]:
  - @tsrx/core@0.1.35
  - @tsrx/typescript-plugin@0.3.89

## 0.3.88

### Patch Changes

- [`22a71e4`](https://github.com/Ripple-TS/ripple/commit/22a71e4e7c7670f0a502c3006ec4e203a3419d74)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Make the function component
  auto-completion show up when @ is typed

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.88

## 0.3.87

### Patch Changes

- [#1317](https://github.com/Ripple-TS/ripple/pull/1317)
  [`d70bd3e`](https://github.com/Ripple-TS/ripple/commit/d70bd3e96c9330667e53f046882408ab54770a5e)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Improve the
  `function component` completion snippet: it is now offered when typing
  `export func…` (it was suppressed inside an `export` statement), and it is no
  longer suggested while typing `@` (it is not an `@`-directive).

- Updated dependencies
  [[`cc95ffa`](https://github.com/Ripple-TS/ripple/commit/cc95ffaef3f3d3cd252176ea94308f89739f0212)]:
  - @tsrx/core@0.1.34
  - @tsrx/typescript-plugin@0.3.87

## 0.3.86

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.86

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
  - @tsrx/typescript-plugin@0.3.85

## 0.3.84

### Patch Changes

- Updated dependencies
  [[`cc3176b`](https://github.com/Ripple-TS/ripple/commit/cc3176b4e40021021986830bdfa3295530715432),
  [`cc3176b`](https://github.com/Ripple-TS/ripple/commit/cc3176b4e40021021986830bdfa3295530715432)]:
  - @tsrx/core@0.1.32
  - @tsrx/typescript-plugin@0.3.84

## 0.3.83

### Patch Changes

- Updated dependencies
  [[`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e),
  [`8747e8f`](https://github.com/Ripple-TS/ripple/commit/8747e8f306628443d3c4d73bce0d79e986f5966e)]:
  - @tsrx/core@0.1.31
  - @tsrx/typescript-plugin@0.3.83

## 0.3.82

### Patch Changes

- Updated dependencies
  [[`b104604`](https://github.com/Ripple-TS/ripple/commit/b10460473fec0ee68b4963cbc2a3d9d5bb3bc633)]:
  - @tsrx/core@0.1.30
  - @tsrx/typescript-plugin@0.3.82

## 0.3.81

### Patch Changes

- Updated dependencies
  [[`67de047`](https://github.com/Ripple-TS/ripple/commit/67de047d103f39673b25910e1a97760278820999),
  [`1c645c8`](https://github.com/Ripple-TS/ripple/commit/1c645c8f854df23bb1271b3402d1885616b525cd),
  [`b1256fd`](https://github.com/Ripple-TS/ripple/commit/b1256fdb5bf279ee7dd20bf1a71dcfccc47e279c)]:
  - @tsrx/core@0.1.29
  - @tsrx/typescript-plugin@0.3.81

## 0.3.80

### Patch Changes

- Updated dependencies
  [[`f001849`](https://github.com/Ripple-TS/ripple/commit/f00184940979a77cbf6873a811caaaa436feab46),
  [`4af2591`](https://github.com/Ripple-TS/ripple/commit/4af259139d118a27d177531aa6a21435a3f3a015),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482),
  [`87afc5d`](https://github.com/Ripple-TS/ripple/commit/87afc5d3f4c73e604cd245865e27d29e40435482),
  [`f1a4c10`](https://github.com/Ripple-TS/ripple/commit/f1a4c10d2ad8ed604375f36f7ae3b653fe95ed1a)]:
  - @tsrx/core@0.1.28
  - @tsrx/typescript-plugin@0.3.80

## 0.3.79

### Patch Changes

- Updated dependencies
  [[`60a78c9`](https://github.com/Ripple-TS/ripple/commit/60a78c9def09eed6d706c42bc751d2d051d1d57f)]:
  - @tsrx/core@0.1.27
  - @tsrx/typescript-plugin@0.3.79

## 0.3.78

### Patch Changes

- Updated dependencies
  [[`92982ee`](https://github.com/Ripple-TS/ripple/commit/92982ee5cd2e6d971b5b650ec1df70483c9716aa),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9),
  [`b826234`](https://github.com/Ripple-TS/ripple/commit/b8262342111a977ba5a0d44086154e386b06f4b9)]:
  - @tsrx/core@0.1.26
  - @tsrx/typescript-plugin@0.3.78

## 0.3.77

### Patch Changes

- Updated dependencies
  [[`d14ec84`](https://github.com/Ripple-TS/ripple/commit/d14ec84f26233e514be9e59ffc94e61db5089587),
  [`921fb9c`](https://github.com/Ripple-TS/ripple/commit/921fb9ce6485db41527b631f5236b7abbac74986),
  [`1693c9e`](https://github.com/Ripple-TS/ripple/commit/1693c9e6daf1421e71171fe3c50e37adfc858b69)]:
  - @tsrx/core@0.1.25
  - @tsrx/typescript-plugin@0.3.77

## 0.3.76

### Patch Changes

- Updated dependencies
  [[`6fd49c9`](https://github.com/Ripple-TS/ripple/commit/6fd49c9dd737e889844e254763f66e13ea4a7241)]:
  - @tsrx/core@0.1.24
  - @tsrx/typescript-plugin@0.3.76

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
  - @tsrx/typescript-plugin@0.3.75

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

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Add `@empty { ... }` fallbacks
  for TSRX `@for` loops, require prefixed template continuation clauses such as
  `@else`, `@empty`, `@pending`, `@catch`, `@case`, and `@default`, and reject
  direct `continue`, `break`, and `return` statements inside `@for` loop bodies
  and `@if` template branches.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Update language tooling for
  TSRX template fences, JSX control-flow directives, and JSX-shaped AST nodes.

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
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)]:
  - @tsrx/core@0.1.22
  - @tsrx/typescript-plugin@0.3.74

## 0.3.73

### Patch Changes

- [#1198](https://github.com/Ripple-TS/ripple/pull/1198)
  [`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)
  Thanks [@trueadm](https://github.com/trueadm)! - Remove the unused namespaced
  TSX island feature and React bridge package.

- Updated dependencies
  [[`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21),
  [`e00f596`](https://github.com/Ripple-TS/ripple/commit/e00f5961d5668c054435c8a366ef2a6da6e4a381)]:
  - @tsrx/core@0.1.21
  - @tsrx/typescript-plugin@0.3.73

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
  - @tsrx/typescript-plugin@0.3.72

## 0.3.71

### Patch Changes

- Updated dependencies
  [[`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc),
  [`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc)]:
  - @tsrx/core@0.1.19
  - @tsrx/typescript-plugin@0.3.71

## 0.3.70

### Patch Changes

- Updated dependencies
  [[`5c0b0ff`](https://github.com/Ripple-TS/ripple/commit/5c0b0ff031ddfb319bb048d627e2d2a2a49c1f1d)]:
  - @tsrx/core@0.1.18
  - @tsrx/typescript-plugin@0.3.70

## 0.3.69

### Patch Changes

- Updated dependencies
  [[`054bd1e`](https://github.com/Ripple-TS/ripple/commit/054bd1e75347e395f6c096f8e293d1baf8e03549)]:
  - @tsrx/core@0.1.17
  - @tsrx/typescript-plugin@0.3.69

## 0.3.68

### Patch Changes

- Updated dependencies
  [[`d045396`](https://github.com/Ripple-TS/ripple/commit/d0453962cfe1df7a98a0981b0bf3e5729195a9ae)]:
  - @tsrx/core@0.1.16
  - @tsrx/typescript-plugin@0.3.68

## 0.3.67

### Patch Changes

- Updated dependencies
  [[`ea717f2`](https://github.com/Ripple-TS/ripple/commit/ea717f2ac20901aca59946c1cea8066c28a4220c),
  [`d083ab8`](https://github.com/Ripple-TS/ripple/commit/d083ab8e802259fa6d8b7bf9bb64d4be899848c4)]:
  - @tsrx/core@0.1.15
  - @tsrx/typescript-plugin@0.3.67

## 0.3.66

### Patch Changes

- Updated dependencies
  [[`1dc0331`](https://github.com/Ripple-TS/ripple/commit/1dc0331f7b7296545ee459dc31a92057871cbb0d),
  [`bf1cb96`](https://github.com/Ripple-TS/ripple/commit/bf1cb96f2ea9b325e30f5a051c451f92659d20f9)]:
  - @tsrx/core@0.1.14
  - @tsrx/typescript-plugin@0.3.66

## 0.3.65

### Patch Changes

- Updated dependencies
  [[`95c2976`](https://github.com/Ripple-TS/ripple/commit/95c2976b9ec2c20c4160ad13b636c1ed03e863ef)]:
  - @tsrx/core@0.1.13
  - @tsrx/typescript-plugin@0.3.65

## 0.3.64

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.64

## 0.3.63

### Patch Changes

- Updated dependencies
  [[`2acbbea`](https://github.com/Ripple-TS/ripple/commit/2acbbea9253ac8f516fe0d3a7a38331490e6fd8b),
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04)]:
  - @tsrx/core@0.1.12
  - @tsrx/typescript-plugin@0.3.63

## 0.3.62

### Patch Changes

- [#1144](https://github.com/Ripple-TS/ripple/pull/1144)
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Keep document symbol
  parent ranges wide enough for nested locals to appear in editor breadcrumbs.

- [#1144](https://github.com/Ripple-TS/ripple/pull/1144)
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Stop treating target
  compiler packages as bundled language-server dependencies.

- [#1144](https://github.com/Ripple-TS/ripple/pull/1144)
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Add document symbol
  support for TSRX editor outlines.

- Updated dependencies
  [[`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)]:
  - @tsrx/typescript-plugin@0.3.62

## 0.3.61

### Patch Changes

- Updated dependencies
  [[`0de733f`](https://github.com/Ripple-TS/ripple/commit/0de733f05800df5d3854eb69e012e9aeaf098f8a)]:
  - @tsrx/core@0.1.11
  - @tsrx/typescript-plugin@0.3.61

## 0.3.60

### Patch Changes

- Updated dependencies
  [[`8c064c8`](https://github.com/Ripple-TS/ripple/commit/8c064c888b60e4fcf88f6828e51792b3bba5797a)]:
  - @tsrx/core@0.1.10
  - @tsrx/typescript-plugin@0.3.60

## 0.3.59

### Patch Changes

- Updated dependencies
  [[`b1d6de0`](https://github.com/Ripple-TS/ripple/commit/b1d6de05912aca4cf40af68f291851eda706140c)]:
  - @tsrx/core@0.1.9
  - @tsrx/typescript-plugin@0.3.59

## 0.3.58

### Patch Changes

- Updated dependencies
  [[`b54fdfc`](https://github.com/Ripple-TS/ripple/commit/b54fdfc3ebfea29ac613307b76732c5bf5f49ab5),
  [`165703c`](https://github.com/Ripple-TS/ripple/commit/165703c588b52f3dc0d26c06187f21700d448693),
  [`632dff5`](https://github.com/Ripple-TS/ripple/commit/632dff50ab970186b6a5b19950d1ae775cd27145)]:
  - @tsrx/core@0.1.8
  - @tsrx/typescript-plugin@0.3.58

## 0.3.57

### Patch Changes

- Updated dependencies
  [[`2b1f746`](https://github.com/Ripple-TS/ripple/commit/2b1f7469ab31713140a5baf912a19fa8eedb9234),
  [`e4a04dd`](https://github.com/Ripple-TS/ripple/commit/e4a04ddb4bbc8e21a9c7c2c65b179d764b72e4fb)]:
  - @tsrx/core@0.1.7
  - @tsrx/typescript-plugin@0.3.57

## 0.3.56

### Patch Changes

- [`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Republish version with the
  new publish.yaml workflow

- Updated dependencies
  [[`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)]:
  - @tsrx/core@0.1.6
  - @tsrx/typescript-plugin@0.3.56

## 0.3.55

### Patch Changes

- [#1116](https://github.com/Ripple-TS/ripple/pull/1116)
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Allow native TSRX template
  expression containers to recover from a trailing semicolon before the closing
  brace while reporting an editor diagnostic.

- Updated dependencies
  [[`de27e18`](https://github.com/Ripple-TS/ripple/commit/de27e182d002ea736aee992acca4cbf9873a307d),
  [`59e1e32`](https://github.com/Ripple-TS/ripple/commit/59e1e328607598fe342abbba35f76e5fadb9ca5c),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`18b4aef`](https://github.com/Ripple-TS/ripple/commit/18b4aefa8127e56a9f1b3058da2d4d2172551579)]:
  - @tsrx/core@0.1.5
  - @tsrx/typescript-plugin@0.3.55

## 0.3.54

### Patch Changes

- Updated dependencies
  [[`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26),
  [`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26),
  [`509170b`](https://github.com/Ripple-TS/ripple/commit/509170ba3cecc611ba1798575c70555070665736)]:
  - @tsrx/core@0.1.4
  - @tsrx/typescript-plugin@0.3.54

## 0.3.53

### Patch Changes

- Updated dependencies
  [[`5a59d73`](https://github.com/Ripple-TS/ripple/commit/5a59d73daf60b2652c86ffad2a4eaf3d801e40d7),
  [`4f360f0`](https://github.com/Ripple-TS/ripple/commit/4f360f008edf61492cf85afa646c797c80a73f22),
  [`c042672`](https://github.com/Ripple-TS/ripple/commit/c04267255d35945753ca8090006622c96fa0a14f),
  [`a9d640f`](https://github.com/Ripple-TS/ripple/commit/a9d640f0728996b3f21b452ffe6040e54d82609c),
  [`5a59d73`](https://github.com/Ripple-TS/ripple/commit/5a59d73daf60b2652c86ffad2a4eaf3d801e40d7),
  [`2ae792c`](https://github.com/Ripple-TS/ripple/commit/2ae792cdca7d466e552a330ea965cefec2b1f5a5),
  [`96360f3`](https://github.com/Ripple-TS/ripple/commit/96360f36306180e67ce69e464dd545773e57e8b1)]:
  - @tsrx/core@0.1.3
  - @tsrx/typescript-plugin@0.3.53

## 0.3.52

### Patch Changes

- Updated dependencies
  [[`2010290`](https://github.com/Ripple-TS/ripple/commit/20102904d68951b47dce3958f88ddd1fc150e7a1)]:
  - @tsrx/core@0.1.2
  - @tsrx/typescript-plugin@0.3.52

## 0.3.51

### Patch Changes

- [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Patch packages currently
  versioned at 0.3.50 to fix the bump that caused major 1.0.0 release with a minor
  changeset.

- Updated dependencies
  [[`0fdf340`](https://github.com/Ripple-TS/ripple/commit/0fdf3408417a7565a00304b766e958b438b3c834),
  [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)]:
  - @tsrx/core@0.1.1
  - @tsrx/typescript-plugin@0.3.51

## 0.3.50

### Patch Changes

- Updated dependencies
  [[`2a85e9b`](https://github.com/Ripple-TS/ripple/commit/2a85e9bb73f4d82f2bd2273c33735b4dc7b82d5f)]:
  - @tsrx/core@0.1.0
  - @tsrx/typescript-plugin@0.3.50

## 0.3.49

### Patch Changes

- Updated dependencies
  [[`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471)]:
  - @tsrx/core@0.0.28
  - @tsrx/typescript-plugin@0.3.49

## 0.3.48

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.48

## 0.3.47

### Patch Changes

- Updated dependencies
  [[`eae7b40`](https://github.com/Ripple-TS/ripple/commit/eae7b4047f4d8cc7a0278fb48ffe630d73a592c6),
  [`29ac6d7`](https://github.com/Ripple-TS/ripple/commit/29ac6d757b376e4102c4c8c8d3d47f7ae3afdd00),
  [`b34b95a`](https://github.com/Ripple-TS/ripple/commit/b34b95a808ec801109d1818f4d24ae0bbc00f66b),
  [`cf60dba`](https://github.com/Ripple-TS/ripple/commit/cf60dbaf9c6be84d6e95f9c5d66b64d8927494c9),
  [`4cd0986`](https://github.com/Ripple-TS/ripple/commit/4cd0986201e960cd8544d0f789d17a217e93f954),
  [`a960343`](https://github.com/Ripple-TS/ripple/commit/a960343169aee906162211c502b6cc6b74e2a124)]:
  - @tsrx/core@0.0.27
  - @tsrx/typescript-plugin@0.3.47

## 0.3.46

### Patch Changes

- Updated dependencies
  [[`8125c73`](https://github.com/Ripple-TS/ripple/commit/8125c73b37e7b201dbb0a078e3583c022ceb7687)]:
  - @tsrx/core@0.0.26
  - @tsrx/typescript-plugin@0.3.46

## 0.3.45

### Patch Changes

- Updated dependencies
  [[`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`3928ac8`](https://github.com/Ripple-TS/ripple/commit/3928ac8816399f9eccfd40081d480042a9d74030)]:
  - @tsrx/core@0.0.25
  - @tsrx/typescript-plugin@0.3.45

## 0.3.44

### Patch Changes

- Updated dependencies
  [[`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f),
  [`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f)]:
  - @tsrx/core@0.0.24
  - @tsrx/typescript-plugin@0.3.44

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
  - @tsrx/typescript-plugin@0.3.43

## 0.3.42

### Patch Changes

- [#1027](https://github.com/Ripple-TS/ripple/pull/1027)
  [`4efd806`](https://github.com/Ripple-TS/ripple/commit/4efd8062b7494f88fd7d623403dc6c1b426a0495)
  Thanks [@leonidaz](https://github.com/leonidaz)! - We will no bump up the
  language-server version in zed's package.json config field automatically to keep
  things in sync

  Fixed issue with Zed to look and find the project's language-server first -
  useful for dev

  language-server was pointing to dist but dist wasn't published, also issues with
  bin, etc.

- Updated dependencies
  [[`b4cc83f`](https://github.com/Ripple-TS/ripple/commit/b4cc83f07d8777d5882d1e853493941a3f6224ae)]:
  - @tsrx/core@0.0.22
  - @tsrx/typescript-plugin@0.3.42

## 0.3.41

### Patch Changes

- Updated dependencies
  [[`76fd362`](https://github.com/Ripple-TS/ripple/commit/76fd3622f3e6432787fadb1a96337541424b25aa)]:
  - @tsrx/core@0.0.21
  - @tsrx/typescript-plugin@0.3.41

## 0.3.40

### Patch Changes

- Updated dependencies
  [[`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d),
  [`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d)]:
  - @tsrx/core@0.0.20
  - @tsrx/typescript-plugin@0.3.40

## 0.3.39

### Patch Changes

- Updated dependencies
  [[`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108)]:
  - @tsrx/core@0.0.19
  - @tsrx/typescript-plugin@0.3.39

## 0.3.38

### Patch Changes

- Updated dependencies
  [[`088299c`](https://github.com/Ripple-TS/ripple/commit/088299ce94a6022c017ce2e56c7e1b59bd5973f7),
  [`bce43be`](https://github.com/Ripple-TS/ripple/commit/bce43be304812ca04dd8d196e2439f28ea392237)]:
  - @tsrx/core@0.0.18
  - @tsrx/typescript-plugin@0.3.38

## 0.3.37

### Patch Changes

- Updated dependencies
  [[`c631ab0`](https://github.com/Ripple-TS/ripple/commit/c631ab0076b7e2cb30f4998101b54c3a86e78c61)]:
  - @tsrx/core@0.0.17
  - @tsrx/typescript-plugin@0.3.37

## 0.3.36

### Patch Changes

- Updated dependencies
  [[`f660969`](https://github.com/Ripple-TS/ripple/commit/f66096972bc8d2f03061e6018d03e40207761aaa)]:
  - @tsrx/core@0.0.16
  - @tsrx/typescript-plugin@0.3.36

## 0.3.35

### Patch Changes

- Updated dependencies
  [[`0ad85f1`](https://github.com/Ripple-TS/ripple/commit/0ad85f1107ce9bddb72cee44b908a34c5264c0b5),
  [`7684132`](https://github.com/Ripple-TS/ripple/commit/7684132ed71db6c550ecbe1c623975ddbed96be5)]:
  - @tsrx/core@0.0.15
  - @tsrx/typescript-plugin@0.3.35

## 0.3.34

### Patch Changes

- [#986](https://github.com/Ripple-TS/ripple/pull/986)
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Improve lazy destructuring
  editor support for TSX targets, including typed virtual params, hover display
  rewrites, and loose-mode diagnostics for duplicate lazy parameter names.

- Updated dependencies
  [[`383feed`](https://github.com/Ripple-TS/ripple/commit/383feed84b09541c0b58992c09816b5a15c2d2d8),
  [`cf4f06e`](https://github.com/Ripple-TS/ripple/commit/cf4f06e8bcbb41f863d047dfaa6d9d17ed212163),
  [`fcd25aa`](https://github.com/Ripple-TS/ripple/commit/fcd25aa549db0d56ccbd596b657b856a5061e20f),
  [`30126c7`](https://github.com/Ripple-TS/ripple/commit/30126c753c3a08809bacd07c8cf2eca84e8f8cbb),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`3ddb1a9`](https://github.com/Ripple-TS/ripple/commit/3ddb1a92ffeb48a7d47c445b929b982a2b96e123),
  [`fee8620`](https://github.com/Ripple-TS/ripple/commit/fee8620fa4e82a7c7e4adb3e434e9db552a3e157),
  [`2fcacb4`](https://github.com/Ripple-TS/ripple/commit/2fcacb471d7780074f92b20c9b394f7650a941bb),
  [`8e2aa8e`](https://github.com/Ripple-TS/ripple/commit/8e2aa8e75678c9ebc9b72055f4da474c82a8e834)]:
  - @tsrx/typescript-plugin@0.3.34
  - @tsrx/core@0.0.14

## 0.3.33

### Patch Changes

- Updated dependencies
  [[`a9f706d`](https://github.com/Ripple-TS/ripple/commit/a9f706d6626dc1a9e8505d9ea8f16989b2b024b3),
  [`3e07109`](https://github.com/Ripple-TS/ripple/commit/3e071098508449158fa11f2ae48c912d4d673b68),
  [`112cfd9`](https://github.com/Ripple-TS/ripple/commit/112cfd9fbfd4412efea543abc55deceb186cf351)]:
  - @tsrx/core@0.0.13
  - @tsrx/typescript-plugin@0.3.33

## 0.3.32

### Patch Changes

- Updated dependencies
  [[`ea56fa0`](https://github.com/Ripple-TS/ripple/commit/ea56fa021798afe8621699d11b7e1d9e675cbfb4)]:
  - @tsrx/core@0.0.12
  - @tsrx/typescript-plugin@0.3.32

## 0.3.31

### Patch Changes

- Updated dependencies
  [[`079617d`](https://github.com/Ripple-TS/ripple/commit/079617d639569e4cb2c79239011a6b892dbdbb45),
  [`7529e1f`](https://github.com/Ripple-TS/ripple/commit/7529e1fe3f0870319bd3399501fd2eb43c516065)]:
  - @tsrx/typescript-plugin@0.3.31
  - @tsrx/core@0.0.11

## 0.3.30

### Patch Changes

- Updated dependencies
  [[`7f59ed8`](https://github.com/Ripple-TS/ripple/commit/7f59ed80d7b44c847fb9eb8bf00d4fe9835c3136)]:
  - @tsrx/core@0.0.10
  - @tsrx/typescript-plugin@0.3.30

## 0.3.29

### Patch Changes

- Updated dependencies
  [[`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a),
  [`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a)]:
  - @tsrx/core@0.0.9
  - @tsrx/typescript-plugin@0.3.29

## 0.3.28

### Patch Changes

- Updated dependencies
  [[`4292598`](https://github.com/Ripple-TS/ripple/commit/42925982e88f48f0af6cc74deeaa3c17bc6657cf),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8)]:
  - @tsrx/core@0.0.8
  - @tsrx/typescript-plugin@0.3.28

## 0.3.27

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.27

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
  [`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3),
  [`fab49f7`](https://github.com/Ripple-TS/ripple/commit/fab49f7da8ec13c981f1c7b3102703d0c349fc1e)]:
  - @tsrx/typescript-plugin@0.3.26
  - @tsrx/core@0.0.7

## 1.0.1

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@1.0.1

## 1.0.0

### Patch Changes

- Updated dependencies
  [[`e9da9cb`](https://github.com/Ripple-TS/ripple/commit/e9da9cbdd42c28f129ee643366c06f8779b8f931)]:
  - @tsrx/core@0.0.6
  - @ripple-ts/typescript-plugin@1.0.0

## 0.3.25

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.25

## 0.3.24

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.24

## 0.3.23

### Patch Changes

- Updated dependencies
  [[`d027c6c`](https://github.com/Ripple-TS/ripple/commit/d027c6c84fd3ba7c577c52b9fdade77e7ff886e0)]:
  - @tsrx/core@0.0.5
  - @ripple-ts/typescript-plugin@0.3.23

## 0.3.22

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.22

## 0.3.21

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.21

## 0.3.20

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.20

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

- Updated dependencies
  [[`7610ef8`](https://github.com/Ripple-TS/ripple/commit/7610ef84847bb77cc83488a902ecb6f96594e113)]:
  - @ripple-ts/typescript-plugin@0.3.19

## 0.3.18

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.18

## 0.3.17

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.17

## 0.3.16

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.16

## 0.3.15

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.15

## 0.3.14

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.14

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
- Updated dependencies
  [[`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)]:
  - @ripple-ts/typescript-plugin@0.3.13

## 0.3.12

### Patch Changes

- [#859](https://github.com/Ripple-TS/ripple/pull/859)
  [`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)
  Thanks [@trueadm](https://github.com/trueadm)! - Add first-phase `.tsrx` support
  across the core Ripple tooling so Vite, Rollup, TypeScript, the language server,
  Prettier, ESLint, and editor integrations accept both `.ripple` and `.tsrx`
  files.

- Updated dependencies
  [[`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)]:
  - @ripple-ts/typescript-plugin@0.3.12

## 0.3.11

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.11

## 0.3.10

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.10

## 0.3.9

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.9

## 0.3.8

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.8

## 0.3.7

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.7

## 0.3.6

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.5

## 0.3.4

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.3.1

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
  - @ripple-ts/typescript-plugin@0.3.0

## 0.2.216

### Patch Changes

- [#764](https://github.com/Ripple-TS/ripple/pull/764)
  [`95ea864`](https://github.com/Ripple-TS/ripple/commit/95ea8645b2cb27e2610a4ace4c8fb238c92d441a)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fixes syntax color
  highlighting for `pending`

- Updated dependencies
  [[`95ea864`](https://github.com/Ripple-TS/ripple/commit/95ea8645b2cb27e2610a4ace4c8fb238c92d441a)]:
  - @ripple-ts/typescript-plugin@0.2.216

## 0.2.215

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.215

## 0.2.214

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.214

## 0.2.213

### Patch Changes

- [#717](https://github.com/Ripple-TS/ripple/pull/717)
  [`6c1c21c`](https://github.com/Ripple-TS/ripple/commit/6c1c21ce8225ea7e9820be16626e68b5156c8f5e)
  Thanks [@copilot-swe-agent](https://github.com/apps/copilot-swe-agent)! - Fix
  language server not recognizing changes to `.ts` files

  The language server now watches TypeScript and JavaScript files for changes on
  disk. Previously, modifications to `.ts` files imported by `.ripple` files would
  not be picked up by the language server until it was restarted, causing stale
  diagnostics. This was because the `workspace/didChangeWatchedFiles` connection
  handler was never registered (it requires calling
  `server.fileWatcher.watchFiles()`). The fix adds explicit file watcher
  registration for all TypeScript/JavaScript file extensions in the server's
  `onInitialized` callback.

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.213

## 0.2.212

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.212

## 0.2.211

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.211

## 0.2.210

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.210

## 0.2.209

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/typescript-plugin@0.2.209
