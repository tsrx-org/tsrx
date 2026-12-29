# Changelog

## 2.2.39

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.34
  - @tsrx/typescript-plugin@0.7.34

## 2.2.38

### Patch Changes

- Updated dependencies
  [[`cbdc1df`](https://github.com/tsrx-org/tsrx/commit/cbdc1dfa1479b804fa59990aa510be5464dd33fb)]:
  - @tsrx/typescript-plugin@0.7.33
  - @tsrx/language-server@0.7.33

## 2.2.37

### Patch Changes

- Updated dependencies
  [[`2b4a90d`](https://github.com/tsrx-org/tsrx/commit/2b4a90dee1263eb581eb3a283be7c935a00a2ea6),
  [`3833c34`](https://github.com/tsrx-org/tsrx/commit/3833c34a15a44d064a0581f62e16d01525bbecd6),
  [`5629d36`](https://github.com/tsrx-org/tsrx/commit/5629d36d3840a6e8c1a3bc09e30f73f834cbbce2)]:
  - @tsrx/typescript-plugin@0.7.32
  - @tsrx/language-server@0.7.32

## 2.2.36

### Patch Changes

- Updated dependencies
  [[`3b0e6fe`](https://github.com/tsrx-org/tsrx/commit/3b0e6fe0a5d6924d454268e937766a6486c188e3)]:
  - @tsrx/typescript-plugin@0.7.31
  - @tsrx/language-server@0.7.31

## 2.2.35

### Patch Changes

- [#1650](https://github.com/tsrx-org/tsrx/pull/1650)
  [`38f3130`](https://github.com/tsrx-org/tsrx/commit/38f31308dff3258c16d1ca333b43f22b88cac47b)
  Thanks [@trueadm](https://github.com/trueadm)! - The TextMate grammar highlights
  `component` declarations and the render types `renders`, `renders?` and
  `renders*` ([#1648](https://github.com/tsrx-org/tsrx/issues/1648)).
- Updated dependencies
  [[`2424ae6`](https://github.com/tsrx-org/tsrx/commit/2424ae69b22f827f57eb89c7b129a431ed702167),
  [`7f35b46`](https://github.com/tsrx-org/tsrx/commit/7f35b46c347ed552b14c56691167b6b8ff094a06)]:
  - @tsrx/typescript-plugin@0.7.30
  - @tsrx/language-server@0.7.30

## 2.2.34

### Patch Changes

- [#1643](https://github.com/tsrx-org/tsrx/pull/1643)
  [`acc899e`](https://github.com/tsrx-org/tsrx/commit/acc899e74a7a2d12381a03ab81f156312133070d)
  Thanks [@trueadm](https://github.com/trueadm)! - On VS Code 1.139 and newer,
  with TypeScript 7 turned on and only the TypeScript 7 Nightly extension
  installed, the VS Code extension now says that nothing type-checks `.tsrx`
  files, which is what happens: from 1.139, VS Code's own TypeScript also stands
  down for the Nightly extension, which only ships a compiler and runs no server.
  The status item says "No type checking" instead of "VS Code TypeScript", a
  notice offers to install the TypeScript 7 extension or turn TypeScript 7 off,
  and the TSRX language server closes tags again. VS Code 1.138 and older keep
  their own TypeScript on in that setup, and the extension still treats `.tsrx`
  files there as served by it.

- [#1641](https://github.com/tsrx-org/tsrx/pull/1641)
  [`c10edda`](https://github.com/tsrx-org/tsrx/commit/c10edda6909ee6e6bf52a94861dfeac6ec2d7ba4)
  Thanks [@trueadm](https://github.com/trueadm)! - TypeScript 7.1 is released, so
  `tsrx-tsc` and the VS Code extension now tell you to install `typescript@latest`
  to type-check `.tsrx` files with TypeScript 7, where they suggested
  `typescript@next` or `typescript@rc`.

- [#1640](https://github.com/tsrx-org/tsrx/pull/1640)
  [`559f5ee`](https://github.com/tsrx-org/tsrx/commit/559f5eeb10b62569af534275acf9791f0135d630)
  Thanks [@trueadm](https://github.com/trueadm)! - The VS Code extension now sends
  file events to the TSRX language server in batches, so a workspace where dev
  servers or watch builds write files nonstop no longer grows the extension host's
  memory until VS Code kills the window
  ([#1084](https://github.com/tsrx-org/tsrx/issues/1084)). vscode-languageclient
  queues every file event and sends the queue only once none has arrived for 250
  ms, with no maximum wait, so a steady stream of events from a directory the
  extension does not recognize as build output (such as `dist`) was never sent and
  grew without limit. The extension now holds at most one event per file and
  passes them on half a second after the first, which gives the client the quiet
  250 ms it waits for after each batch. A file created and deleted in between
  sends nothing, and a file deleted and created again sends one change.

- [#1642](https://github.com/tsrx-org/tsrx/pull/1642)
  [`1a4318c`](https://github.com/tsrx-org/tsrx/commit/1a4318c51ae169887865dddeeeb6915cde6d273f)
  Thanks [@trueadm](https://github.com/trueadm)! - The TypeScript 7 extension
  1.1.0 has TypeScript 7.1.2 built in, which checks `.tsrx` files, so the
  TypeScript 7 setup in VS Code needs no setting and no TypeScript in the project.
  When an older TypeScript 7 extension runs its built-in 7.0.2, the extension's
  notice now says to update the TypeScript 7 extension to 1.1.0 or newer.

- [#1644](https://github.com/tsrx-org/tsrx/pull/1644)
  [`22dd1c9`](https://github.com/tsrx-org/tsrx/commit/22dd1c9418e6685714bb4df7bdc7a94ef11cb40f)
  Thanks [@trueadm](https://github.com/trueadm)! - No longer warn at start-up that
  `.tsrx` files cannot be type-checked when a workspace `tsdk` setting names
  TypeScript 7.0. The TypeScript 7 extension 1.1.0 runs its built-in 7.1.2 until
  the user allows that setting. The warning now waits until the TypeScript 7
  server reports which compiler it runs.
- Updated dependencies
  [[`eab0ea0`](https://github.com/tsrx-org/tsrx/commit/eab0ea0e8b8b9567ea220690edde7ca0afe0a012),
  [`400d1bb`](https://github.com/tsrx-org/tsrx/commit/400d1bbc1dab2684b38c92dc5eb138866a6230d3),
  [`c6098c8`](https://github.com/tsrx-org/tsrx/commit/c6098c89f05fb85d009416c9b8d7ad44392f7cc5),
  [`c10edda`](https://github.com/tsrx-org/tsrx/commit/c10edda6909ee6e6bf52a94861dfeac6ec2d7ba4)]:
  - @tsrx/language-server@0.7.29
  - @tsrx/typescript-plugin@0.7.29

## 2.2.33

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.28
  - @tsrx/typescript-plugin@0.7.28

## 2.2.32

### Patch Changes

- Updated dependencies
  [[`78e2b26`](https://github.com/tsrx-org/tsrx/commit/78e2b26f60ab9cf6a550f1cf462ff7952ceb034f)]:
  - @tsrx/language-server@0.7.27
  - @tsrx/typescript-plugin@0.7.27

## 2.2.31

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.26
  - @tsrx/language-server@0.7.26

## 2.2.30

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.25
  - @tsrx/language-server@0.7.25

## 2.2.29

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.24
  - @tsrx/typescript-plugin@0.7.24

## 2.2.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.23
  - @tsrx/language-server@0.7.23

## 2.2.27

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.22
  - @tsrx/language-server@0.7.22

## 2.2.26

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.21
  - @tsrx/language-server@0.7.21

## 2.2.25

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.7.20
  - @tsrx/language-server@0.7.20

## 2.2.24

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.19
  - @tsrx/typescript-plugin@0.7.19

## 2.2.23

### Patch Changes

- Updated dependencies
  [[`828f628`](https://github.com/tsrx-org/tsrx/commit/828f628d7006d03cea8cc7e0512dfe503574bf6e)]:
  - @tsrx/language-server@0.7.18
  - @tsrx/typescript-plugin@0.7.18

## 2.2.22

### Patch Changes

- Updated dependencies
  [[`067df6e`](https://github.com/tsrx-org/tsrx/commit/067df6e29a610d862df19fd381608ce0c0fd6ce9)]:
  - @tsrx/typescript-plugin@0.7.17
  - @tsrx/language-server@0.7.17

## 2.2.21

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.16
  - @tsrx/typescript-plugin@0.7.16

## 2.2.20

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.15
  - @tsrx/typescript-plugin@0.7.15

## 2.2.19

### Patch Changes

- Updated dependencies
  [[`835320d`](https://github.com/tsrx-org/tsrx/commit/835320d4a7660a7e382a166cb2a8c1188e064c98)]:
  - @tsrx/language-server@0.7.14
  - @tsrx/typescript-plugin@0.7.14

## 2.2.18

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.13
  - @tsrx/typescript-plugin@0.7.13

## 2.2.17

### Patch Changes

- Updated dependencies
  [[`6f2eaea`](https://github.com/tsrx-org/tsrx/commit/6f2eaea34119c9ccaf5af22608d8f66930e03c04)]:
  - @tsrx/language-server@0.7.12
  - @tsrx/typescript-plugin@0.7.12

## 2.2.16

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.11
  - @tsrx/typescript-plugin@0.7.11

## 2.2.15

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

- [#1431](https://github.com/tsrx-org/tsrx/pull/1431)
  [`92d6ffc`](https://github.com/tsrx-org/tsrx/commit/92d6ffc699018633886ade50fbbdb90b7aba9712)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - **TSRX: Go to Source
  Definition** now opens a definition in an unsaved document. Before, it opened a
  `file:` path that doesn't exist. On TypeScript 5.9 and 6, in a tab that VS
  Code's TypeScript doesn't serve, such as a `git:` one, Go to Source Definition
  and Find File References now say "Unknown file type.", as VS Code's own commands
  do, instead of "Cannot read properties of undefined (reading 'includes')". Find
  File References runs that overlap now change `references.preferredLocation` one
  at a time, so each one shows in the References view.
- Updated dependencies
  [[`ce4150b`](https://github.com/tsrx-org/tsrx/commit/ce4150b5e6adc18f336584877f8b4e70a902183c)]:
  - @tsrx/typescript-plugin@0.7.10
  - @tsrx/language-server@0.7.10

## 2.2.14

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.9
  - @tsrx/typescript-plugin@0.7.9

## 2.2.13

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.8
  - @tsrx/typescript-plugin@0.7.8

## 2.2.12

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.7
  - @tsrx/typescript-plugin@0.7.7

## 2.2.11

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.6
  - @tsrx/typescript-plugin@0.7.6

## 2.2.10

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.5
  - @tsrx/typescript-plugin@0.7.5

## 2.2.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.4
  - @tsrx/typescript-plugin@0.7.4

## 2.2.8

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.3
  - @tsrx/typescript-plugin@0.7.3

## 2.2.7

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.7.2
  - @tsrx/typescript-plugin@0.7.2

## 2.2.6

### Patch Changes

- [#1331](https://github.com/tsrx-org/tsrx/pull/1331)
  [`0d54be3`](https://github.com/tsrx-org/tsrx/commit/0d54be38c680c410a8fe6ce08174d33e44157f53)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - With TypeScript 7
  turned on and only the TypeScript 7 Nightly extension installed, the VS Code
  extension now treats `.tsrx` files as served by VS Code's own TypeScript, which
  is what happens: VS Code stands down only for the TypeScript 7 extension or a
  build of it from source. The status item says "VS Code TypeScript" instead of
  "No type checking", the notice that no TypeScript features work no longer
  appears, TSRX: Restart Language Server and Go to Source Definition use VS Code's
  TypeScript, and the TSRX language server no longer closes tags alongside it.
- Updated dependencies
  [[`f23ebb0`](https://github.com/tsrx-org/tsrx/commit/f23ebb0e1da477f396d6ea74a134d1c0a01531f5)]:
  - @tsrx/typescript-plugin@0.7.1
  - @tsrx/language-server@0.7.1

## 2.2.5

### Patch Changes

- [#1295](https://github.com/tsrx-org/tsrx/pull/1295)
  [`972010b`](https://github.com/tsrx-org/tsrx/commit/972010b3654c907baa25cf2f03e3cad9b3d6c6fd)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Warn about a `@{ … }`
  with no output whose only statement is an expression there only for its value,
  such as `<p>@{user.name}</p>`, which renders nothing: `TSRX2035`, the first
  warning TSRX itself reports. In a child list the message says how to render an
  `@` and then the value. A call, an assignment and other expressions that may be
  there for their effect don't warn, nor does a directive, a block with output, or
  a block with more than one statement. Like every warning, it shows only in
  compiles that collect diagnostics, such as the editor and `tsrx-tsc`, and a
  build drops it. Compiled output doesn't change.

  `@tsrx/mcp` now gives each compile error a `severity`, and a warning no longer
  makes `ok` false. `@tsrx/content-mapper` leaves warnings out, since TypeScript 7
  would show each as an error, fail `tsc` on code that compiles, and hide
  TypeScript's own errors in the statement that holds it. The VS Code extension
  keeps the language server's warnings when TypeScript 7 serves the workspace, as
  the content mapper doesn't send them. So on TypeScript 7,
  `tsc --runExternalCode`, `tsrx-tsc` and editors that run the language server
  with `--typescript-backend=native` don't show warnings yet.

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

- [#1221](https://github.com/tsrx-org/tsrx/pull/1221)
  [`d43aac0`](https://github.com/tsrx-org/tsrx/commit/d43aac0e58a555426606c3f7caff38f94b3ed9f8)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The TextMate grammar
  now accepts only HTML whitespace (tab, line feed, form feed, carriage return and
  space) between `</style` or `</script` and the `>` of a closing tag, as the
  compiler does. Before, a non-breaking space or a vertical tab there also ended
  the block, and the CSS or script after it, which the compiler still reads as
  part of the body, was highlighted as markup.

- [#1104](https://github.com/tsrx-org/tsrx/pull/1104)
  [`a283f9d`](https://github.com/tsrx-org/tsrx/commit/a283f9d49654d6a954539fcfe297f54d9b712a31)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The TextMate grammar
  now ends a `<script>` block where the compiler does, at `</script` followed by
  optional whitespace and `>`. Before, `</script >` was not seen as the closing
  tag, and the rest of the file was highlighted as script. A closing tag with a
  line break before its `>` also ends the block. It also highlights `using` and
  `await using` in an `@for` head as declaration keywords, as it already did in
  statements and `for…of` loops.

- [#1180](https://github.com/tsrx-org/tsrx/pull/1180)
  [`985dbfd`](https://github.com/tsrx-org/tsrx/commit/985dbfd446b91c1fffb45b18a3ac5400d82bf137)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The TextMate grammar
  now ends a `<style>` block where the compiler does, at `</style` followed by
  optional whitespace and `>`, as it already did for `<script>`. Before,
  `</style >` was not seen as the closing tag, and the rest of the file was
  highlighted as CSS. A closing tag with a line break before its `>` also ends the
  block.

- [#1299](https://github.com/tsrx-org/tsrx/pull/1299)
  [`2ff978b`](https://github.com/tsrx-org/tsrx/commit/2ff978bf8f6e3dbf337f5a42284d127e2c88b7ae)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The TypeScript 7 setup
  no longer needs `js/ts.tsdk.path` by hand. The TypeScript 7 extension finds
  `node_modules/typescript` since version 1.0.2 and asks whether to use it: choose
  **Use Workspace Version**. TSRX still closes tags in `.tsrx` files, and from
  1.0.2 TypeScript 7 can close some of them too, so to turn closing tags off on
  TypeScript 7, set both `tsrx.autoClosingTags.enabled` and
  `js/ts.autoClosingTags.enabled` to `false`.

  The status item now names the compiler the TypeScript 7 server reports, with
  extension 1.0.2 or newer. It used to name the compiler the settings point to, so
  it could say 7.1, with no notice, while the built-in 7.0.2 ran: with a workspace
  `tsdk` setting the user has not allowed, or with a package whose platform binary
  is missing. For a setting that is not allowed, the notice now opens the
  extension's version picker. Choosing **Use Workspace Version** there also adds
  `"js/ts.experimental.useTsgo": true` to the workspace settings, so committing
  them turns TypeScript 7 on for the whole team.

  Reading the compiler from the extension has one side effect. When the project's
  TypeScript changes in place, as `npm install -D typescript@next` does, the
  TypeScript 7 extension no longer restarts its server on **TSRX: Restart Language
  Server**. It asks to restart the extension host instead.

  TSRX's **Use Project TypeScript** button now also finds `@typescript/native` and
  `@typescript/native-preview`, in the extension's order, and a relative `tsdk`
  setting in a window with several folders and no saved workspace resolves against
  the first folder, as it does in the extension. A `tsdk` setting that names a
  local build now counts.

- Updated dependencies
  [[`1cf3c47`](https://github.com/tsrx-org/tsrx/commit/1cf3c47c2869a67797306655eae9ee2e4972d944),
  [`dd71454`](https://github.com/tsrx-org/tsrx/commit/dd71454b49d48fc83b7f014eade9e93b48c17818),
  [`180067b`](https://github.com/tsrx-org/tsrx/commit/180067b45544efd9638df0d981a05327e7f78a58),
  [`135ce77`](https://github.com/tsrx-org/tsrx/commit/135ce776f67596af641c8f2772d0321dbd73274e),
  [`d34a9d3`](https://github.com/tsrx-org/tsrx/commit/d34a9d3b5da40a1d0efd34d89e85acc8cc72e839),
  [`910dbae`](https://github.com/tsrx-org/tsrx/commit/910dbaea2d709ff2f53bf800042c8914bd336939),
  [`b7b73e5`](https://github.com/tsrx-org/tsrx/commit/b7b73e566a458e4977ea52210627554d1b8bce07),
  [`407f8ca`](https://github.com/tsrx-org/tsrx/commit/407f8cac8cd746698551f737b813850933b23c30),
  [`1e58a65`](https://github.com/tsrx-org/tsrx/commit/1e58a65f2be6ff7d3aee1f4bff521d172b997159)]:
  - @tsrx/language-server@0.7.0
  - @tsrx/typescript-plugin@0.7.0

## 2.2.4

### Patch Changes

- [#1057](https://github.com/tsrx-org/tsrx/pull/1057)
  [`aa13392`](https://github.com/tsrx-org/tsrx/commit/aa133921a960761f79ee69adf18ab225eaf7a440)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The TextMate grammar now
  highlights an element or fragment used as an attribute value without braces,
  such as `<Slot content=<span>…</span> />`. Before, `=<span` was marked as an
  invalid attribute.

- [#1057](https://github.com/tsrx-org/tsrx/pull/1057)
  [`aa13392`](https://github.com/tsrx-org/tsrx/commit/aa133921a960761f79ee69adf18ab225eaf7a440)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The TextMate grammar now
  closes a `<style>` or `<script>` block when the host has not loaded the CSS or
  TypeScript grammar. Before, the block's body was read as tag attributes, and the
  rest of the file stayed inside the tag. Highlighting is unchanged when those
  grammars are loaded.

## 2.2.3

### Patch Changes

- Updated dependencies
  [[`defb663`](https://github.com/tsrx-org/tsrx/commit/defb6639445c76f617a2a080d8d0d00928962fe1),
  [`3322cec`](https://github.com/tsrx-org/tsrx/commit/3322ceca85280c493625e58e92b987bbb3925249)]:
  - @tsrx/language-server@0.6.3
  - @tsrx/typescript-plugin@0.6.3

## 2.2.2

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

- Updated dependencies
  [[`e806335`](https://github.com/tsrx-org/tsrx/commit/e806335fc4ab663c7746e5e946cec72761db7659),
  [`87c8835`](https://github.com/tsrx-org/tsrx/commit/87c88350c4e3d0f5b6ecc1ce60a31a957fa565ac),
  [`495323e`](https://github.com/tsrx-org/tsrx/commit/495323ee83e9a454e59e5b2a2b3d53e76e5d9588),
  [`7accf3c`](https://github.com/tsrx-org/tsrx/commit/7accf3c7fb0d56288827c1804a2d2c1fd1120bff)]:
  - @tsrx/language-server@0.6.2
  - @tsrx/typescript-plugin@0.6.2

## 2.2.1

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

- [#1006](https://github.com/tsrx-org/tsrx/pull/1006)
  [`4403f93`](https://github.com/tsrx-org/tsrx/commit/4403f93f71f29d60d3cea46b55ee145e915d28d1)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The extension ships each
  package it keeps unbundled at the version the TSRX language server resolves: it
  shipped `acorn` 8.16.0 (from an older `@tsrx/core` elsewhere in the workspace),
  while the bundled `@tsrx/core` needs `^8.18.0`. The build now resolves each of
  these packages from the package that depends on it, and fails, naming who needs
  which version, when one would need two versions.

- [#1005](https://github.com/tsrx-org/tsrx/pull/1005)
  [`337ae36`](https://github.com/tsrx-org/tsrx/commit/337ae36e4f11145bff88036144b99683b2f61bac)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Update the VS Code language
  client to vscode-languageclient 10.1.2. After the TSRX language server stops
  unexpectedly and starts again, the TSRX Language Server output no longer shows a
  line that says only `true`. The output and trace channels are now log channels:
  each line shows its time and level, and **Set Log Level** in the Output view
  filters them. Server traces (`tsrx.trace.server`) show at the Trace level.

- [#1007](https://github.com/tsrx-org/tsrx/pull/1007)
  [`628a342`](https://github.com/tsrx-org/tsrx/commit/628a342555e9e3f0528d378ddd7072da968ef4d5)
  Thanks [@leonidaz](https://github.com/leonidaz)! - The extension no longer ships
  a copy of TypeScript 5.9.3 inside its language server bundle, which it never
  loaded: the VSIX is 3.5 MB instead of 7.4 MB. The extension's language server
  runs beside VS Code's own TypeScript and loads none.

- [#1001](https://github.com/tsrx-org/tsrx/pull/1001)
  [`c80453c`](https://github.com/tsrx-org/tsrx/commit/c80453c6bf89276838e2b7ac3333f5452180b80b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - After the TSRX language
  server restarts (**TSRX: Restart Language Server**, a `package.json` or lockfile
  change, or a crash), the TSRX Language Server output shows the new server's
  lines again. The restarted server used to start without `TSRX_DEBUG`, so it
  wrote nothing to the output. vscode-languageclient 9 and the `fork` of VS Code's
  Electron both change the server options object they get, and the next start lost
  the variable. Each start now gets new options.
- Updated dependencies
  [[`72eb4ab`](https://github.com/tsrx-org/tsrx/commit/72eb4ab3206870b0e3592431c998f60aa434a79e),
  [`4c627a3`](https://github.com/tsrx-org/tsrx/commit/4c627a3368e0b2b84ff778c88b9eb34cedb2d6b4)]:
  - @tsrx/language-server@0.6.1
  - @tsrx/typescript-plugin@0.6.1

## 2.2.0

### Minor Changes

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

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Add native TypeScript 7
  support while leaving every TypeScript feature for `.tsrx` files to VS Code's
  selected TypeScript. On TypeScript 5.9/6, the extension contributes and ships
  `@tsrx/typescript-plugin`, so VS Code's tsserver handles `.tsrx` files without a
  tsconfig `plugins` entry. The extension activates Microsoft's TypeScript
  extensions and leaves server selection to them. On TypeScript 7 it registers
  `.tsrx` for configured-project discovery; each project's `contentMappers` entry
  supplies the mapper. The extension neither bundles nor hosts TypeScript, patches
  no other extension, and has no backend setting of its own.

  The TSRX language server always runs slim for TSRX-specific features and compile
  errors; the extension drops its compile-error copy for files the native mapper
  reports on, and, on TypeScript 5.9/6, each compile error that tsserver also
  reports, with the same TypeScript code at the same place (a mistake the parser
  collects, such as a rest element's default or a redeclared `let`), as the
  language server does when it hosts TypeScript. The extension activates when a
  single `.tsrx` file is opened and does not run in untrusted workspaces.
  Migration steps, the compatibility matrix and benchmarks are in
  `packages/content-mapper/ROLLOUT.md`, `COMPATIBILITY.md` and `BENCHMARKS.md`.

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
  Thanks [@leonidaz](https://github.com/leonidaz)! - The extension now closes JSX
  tags in `.tsrx` files itself only while TypeScript 7 serves them
  (`js/ts.experimental.useTsgo` on and a TypeScript 7 extension installed). With
  VS Code's built-in TypeScript, TypeScript closes them through
  `@tsrx/typescript-plugin` (`js/ts.autoClosingTags.enabled`), so the two no
  longer race to insert the same closing tag. The TypeScript 7 extension does not
  close tags in `.tsrx` files yet (microsoft/TypeScript#64564);
  `tsrx.autoClosingTags.enabled` now only applies on TypeScript 7.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Adds **TSRX: Restart Language
  Server** to the Command Palette. It restarts the TSRX language server and the
  TypeScript server that serves `.tsrx` files: VS Code's own TypeScript with the
  TSRX plugin, or TypeScript 7.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - New Command Palette commands
  for `.tsrx` files, because VS Code's own TypeScript commands only run in
  TypeScript and JavaScript files:

  - **TSRX: Go to Project Configuration** opens the nearest `tsconfig.json` above
    the file, where TSRX reads its settings.
  - **TSRX: Sort Imports** and **TSRX: Remove Unused Imports** apply TypeScript's
    source actions. They work on TypeScript 7; on TypeScript 5.9 or 6 they do not
    change `.tsrx` files yet (tsrx-org/tsrx#994).

  The extension no longer adds VS Code's own commands to menus for `.tsrx` files,
  where they never appeared or refused the file: Reload Projects (**TSRX: Restart
  Language Server** covers it), Go to Project Configuration, Sort Imports, Remove
  Unused Imports, and Find File References (tsrx-org/tsrx#993). TSRX's commands
  appear in the Command Palette only in a TSRX workspace, and Go to Source
  Definition only in `.tsrx` files.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Activate Microsoft's
  TypeScript extensions directly and register `.tsrx` through TypeScript 7's
  `registerContentMappers` API for configured-project discovery. Remove the
  workaround that opened JavaScript/TypeScript files or created a temporary
  `tsrx-wake-up.ts`. Projects containing only `.tsrx` source files get TypeScript
  features without opening another file. The mapper still comes from
  `tsconfig.json`. Microsoft's extensions decide which server runs; TSRX neither
  reads their selection settings nor introduces its own.

- [#135](https://github.com/tsrx-org/tsrx/pull/135)
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)
  Thanks [@leonidaz](https://github.com/leonidaz)! - A status item on `.tsrx`
  files now names the TypeScript that serves them and opens the version picker.
  When a setup leaves `.tsrx` files unchecked, or checked by another TypeScript
  than the project's, the extension says what to do, once per window. When
  TypeScript 7 runs its built-in 7.0.2 but the project installs a 7.1 nightly, a
  **Use Project TypeScript** button sets `js/ts.tsdk.path` to it. Nothing changes
  or installs unless you click a button. Whenever a `tsdk` setting changes which
  compiler TypeScript 7 should run, the extension restarts TypeScript 7, which
  otherwise reads these settings only when it starts.

  To type-check `.tsrx` files with TypeScript 7.1, the README now gives three
  steps: install `typescript@next` in the project; set
  `"js/ts.experimental.useTsgo": true` and
  `"js/ts.tsdk.path": "node_modules/typescript"` in your VS Code user settings;
  and install the TypeScript 7 extension. The TypeScript 7 Nightly extension is
  not needed.

- Updated dependencies
  [[`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee),
  [`836eb49`](https://github.com/tsrx-org/tsrx/commit/836eb492898dc8d7300dd31012951c1dd3d1adee)]:
  - @tsrx/language-server@0.6.0
  - @tsrx/typescript-plugin@0.6.0

## 2.1.16

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.5.2
  - @tsrx/typescript-plugin@0.5.2

## 2.1.15

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.5.1
  - @tsrx/typescript-plugin@0.5.1

## 2.1.14

### Patch Changes

- Updated dependencies
  [[`c70964d`](https://github.com/tsrx-org/tsrx/commit/c70964d76055f1bea742bc15b66044042ef5bfcd),
  [`4d47d02`](https://github.com/tsrx-org/tsrx/commit/4d47d02cbba41980a6a17ffb43436cae622377cf)]:
  - @tsrx/typescript-plugin@0.5.0
  - @tsrx/language-server@0.5.0

## 2.1.13

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.12
  - @tsrx/typescript-plugin@0.4.12

## 2.1.12

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.11
  - @tsrx/typescript-plugin@0.4.11

## 2.1.11

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.10
  - @tsrx/typescript-plugin@0.4.10

## 2.1.10

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.9
  - @tsrx/typescript-plugin@0.4.9

## 2.1.9

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.8
  - @tsrx/typescript-plugin@0.4.8

## 2.1.8

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.7
  - @tsrx/typescript-plugin@0.4.7

## 2.1.7

### Patch Changes

- Updated dependencies
  [[`bfb0373`](https://github.com/tsrx-org/tsrx/commit/bfb037311255466297af01fb17bfaa262de8dd00)]:
  - @tsrx/typescript-plugin@0.4.6
  - @tsrx/language-server@0.4.6

## 2.1.6

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.5
  - @tsrx/typescript-plugin@0.4.5

## 2.1.5

### Patch Changes

- Updated dependencies
  [[`0e3f36f`](https://github.com/tsrx-org/tsrx/commit/0e3f36fb824e3fa7a74f3464b24a36679052872d)]:
  - @tsrx/typescript-plugin@0.4.4
  - @tsrx/language-server@0.4.4

## 2.1.4

### Patch Changes

- [#101](https://github.com/tsrx-org/tsrx/pull/101)
  [`1c9d76a`](https://github.com/tsrx-org/tsrx/commit/1c9d76a60b4506f2992cd029e68808c592571ead)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Recognize multiline JSX
  expression boundaries and align theme-relative highlighting roles for member
  access inside embedded JSX expressions. Preserve ordinary function-call
  highlighting when mapping embedded JSX members to WebStorm theme roles.

## 2.1.3

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.3
  - @tsrx/typescript-plugin@0.4.3

## 2.1.2

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.2
  - @tsrx/typescript-plugin@0.4.2

## 2.1.1

### Patch Changes

- Updated dependencies
  [[`f1c2828`](https://github.com/tsrx-org/tsrx/commit/f1c2828b2747b705b02a25f789055c36ead1fd20)]:
  - @tsrx/typescript-plugin@0.4.1
  - @tsrx/language-server@0.4.1

## 2.1.0

### Minor Changes

- [#110](https://github.com/tsrx-org/tsrx/pull/110)
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Remove the `&{ ... }` /
  `&[ ... ]` lazy destructuring rules from the TextMate and Tree-sitter grammars
  and highlight queries, per
  [RFC #106](https://github.com/tsrx-org/tsrx/discussions/106).

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.4.0
  - @tsrx/typescript-plugin@0.4.0

## 2.0.88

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
  - @tsrx/typescript-plugin@0.3.138
  - @tsrx/language-server@0.3.138

## 2.0.87

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.137
  - @tsrx/typescript-plugin@0.3.137

## 2.0.86

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.136
  - @tsrx/typescript-plugin@0.3.136

## 2.0.85

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.135
  - @tsrx/typescript-plugin@0.3.135

## 2.0.84

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.134
  - @tsrx/typescript-plugin@0.3.134

## 2.0.83

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.133
  - @tsrx/typescript-plugin@0.3.133

## 2.0.82

### Patch Changes

- [#53](https://github.com/tsrx-org/tsrx/pull/53)
  [`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Highlight self-closing
  `<style apply={…} />` blocks, `apply` expressions containing `>`, and `<style>`
  blocks in every template position.

- Updated dependencies
  [[`8efcbc8`](https://github.com/tsrx-org/tsrx/commit/8efcbc85bc3910531715f51c9f592588c2464f4c),
  [`8f5d3f0`](https://github.com/tsrx-org/tsrx/commit/8f5d3f0ac3ddc2454a5e3051e5b3cfd1dc797022)]:
  - @tsrx/typescript-plugin@0.3.132
  - @tsrx/language-server@0.3.132

## 2.0.81

### Patch Changes

- Updated dependencies
  [[`0023a55`](https://github.com/tsrx-org/tsrx/commit/0023a55f9fb8394c8af44d9623a5c978d7cb39d0)]:
  - @tsrx/typescript-plugin@0.3.131
  - @tsrx/language-server@0.3.131

## 2.0.80

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.130
  - @tsrx/typescript-plugin@0.3.130

## 2.0.79

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.129
  - @tsrx/typescript-plugin@0.3.129

## 2.0.78

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.128
  - @tsrx/typescript-plugin@0.3.128

## 2.0.77

### Patch Changes

- Updated dependencies []:
  - @tsrx/language-server@0.3.127
  - @tsrx/typescript-plugin@0.3.127

## 2.0.76

### Patch Changes

- Updated dependencies
  [[`16a87b2`](https://github.com/tsrx-org/tsrx/commit/16a87b205dc75ce20aa06a1706b603bc4ebb9bcd)]:
  - @tsrx/language-server@0.3.126
  - @tsrx/typescript-plugin@0.3.126

## 2.0.75

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.124
  - @tsrx/typescript-plugin@0.3.124

## 2.0.74

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.123
  - @tsrx/typescript-plugin@0.3.123

## 2.0.73

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.122
  - @tsrx/typescript-plugin@0.3.122

## 2.0.72

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.121
  - @tsrx/typescript-plugin@0.3.121

## 2.0.71

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.120
  - @tsrx/typescript-plugin@0.3.120

## 2.0.70

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.119
  - @tsrx/typescript-plugin@0.3.119

## 2.0.69

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.118
  - @tsrx/typescript-plugin@0.3.118

## 2.0.68

### Patch Changes

- [#1410](https://github.com/Ripple-TS/ripple/pull/1410)
  [`11b27a0`](https://github.com/Ripple-TS/ripple/commit/11b27a0e8b388e3710f503af35d8cdf3f94d2f2b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - fix: enable Emmet completions
  in `.tsrx` files by default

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

- Updated dependencies
  [[`cd97962`](https://github.com/Ripple-TS/ripple/commit/cd97962752b42ac12b66dc98f0489f3918d63dba)]:
  - @tsrx/typescript-plugin@0.3.117
  - @ripple-ts/language-server@0.3.117

## 2.0.67

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.116
  - @tsrx/typescript-plugin@0.3.116

## 2.0.66

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.115
  - @tsrx/typescript-plugin@0.3.115

## 2.0.65

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.114
  - @tsrx/typescript-plugin@0.3.114

## 2.0.64

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.113
  - @tsrx/typescript-plugin@0.3.113

## 2.0.63

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.112
  - @tsrx/typescript-plugin@0.3.112

## 2.0.62

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.111
  - @tsrx/typescript-plugin@0.3.111

## 2.0.61

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.110
  - @tsrx/typescript-plugin@0.3.110

## 2.0.60

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.109
  - @tsrx/typescript-plugin@0.3.109

## 2.0.59

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.108
  - @tsrx/typescript-plugin@0.3.108

## 2.0.58

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.107
  - @tsrx/typescript-plugin@0.3.107

## 2.0.57

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.106
  - @tsrx/typescript-plugin@0.3.106

## 2.0.56

### Patch Changes

- Updated dependencies
  [[`8c7ffb6`](https://github.com/Ripple-TS/ripple/commit/8c7ffb6cdbd81f8c730a9467806b03462b009800),
  [`8ed16ac`](https://github.com/Ripple-TS/ripple/commit/8ed16ac57a3fa30c0d0ec81729dd2d64df0e6f1b)]:
  - @ripple-ts/language-server@0.3.105
  - @tsrx/typescript-plugin@0.3.105

## 2.0.55

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.104
  - @tsrx/typescript-plugin@0.3.104

## 2.0.54

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.103
  - @tsrx/typescript-plugin@0.3.103

## 2.0.53

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.102
  - @tsrx/typescript-plugin@0.3.102

## 2.0.52

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.101
  - @tsrx/typescript-plugin@0.3.101

## 2.0.51

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.100
  - @tsrx/typescript-plugin@0.3.100

## 2.0.50

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.99
  - @tsrx/typescript-plugin@0.3.99

## 2.0.49

### Patch Changes

- Updated dependencies
  [[`4fe5134`](https://github.com/Ripple-TS/ripple/commit/4fe5134732d7a222425cf73a1d31b815384e9202)]:
  - @tsrx/typescript-plugin@0.3.98
  - @ripple-ts/language-server@0.3.98

## 2.0.48

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.97
  - @tsrx/typescript-plugin@0.3.97

## 2.0.47

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.96
  - @tsrx/typescript-plugin@0.3.96

## 2.0.46

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.95
  - @tsrx/typescript-plugin@0.3.95

## 2.0.45

### Patch Changes

- Updated dependencies
  [[`78502e4`](https://github.com/Ripple-TS/ripple/commit/78502e46929df2165d288dbb2483f48e9254ef35)]:
  - @tsrx/typescript-plugin@0.3.94
  - @ripple-ts/language-server@0.3.94

## 2.0.44

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.93
  - @tsrx/typescript-plugin@0.3.93

## 2.0.43

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.92
  - @tsrx/typescript-plugin@0.3.92

## 2.0.42

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.91
  - @tsrx/typescript-plugin@0.3.91

## 2.0.41

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.90
  - @ripple-ts/language-server@0.3.90

## 2.0.40

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.89
  - @tsrx/typescript-plugin@0.3.89

## 2.0.39

### Patch Changes

- Updated dependencies
  [[`22a71e4`](https://github.com/Ripple-TS/ripple/commit/22a71e4e7c7670f0a502c3006ec4e203a3419d74)]:
  - @ripple-ts/language-server@0.3.88
  - @tsrx/typescript-plugin@0.3.88

## 2.0.38

### Patch Changes

- Updated dependencies
  [[`d70bd3e`](https://github.com/Ripple-TS/ripple/commit/d70bd3e96c9330667e53f046882408ab54770a5e)]:
  - @ripple-ts/language-server@0.3.87
  - @tsrx/typescript-plugin@0.3.87

## 2.0.37

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.86
  - @ripple-ts/language-server@0.3.86

## 2.0.36

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.85
  - @ripple-ts/language-server@0.3.85

## 2.0.35

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.84
  - @tsrx/typescript-plugin@0.3.84

## 2.0.34

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.83
  - @ripple-ts/language-server@0.3.83

## 2.0.33

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.82
  - @tsrx/typescript-plugin@0.3.82

## 2.0.32

### Patch Changes

- [`aee9f25`](https://github.com/Ripple-TS/ripple/commit/aee9f250205f61eb862f29fb55e482302e34d8de)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix grammar regresssion in @
  control flow blocks

## 2.0.31

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.81
  - @tsrx/typescript-plugin@0.3.81

## 2.0.30

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.80
  - @tsrx/typescript-plugin@0.3.80

## 2.0.29

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.79
  - @tsrx/typescript-plugin@0.3.79

## 2.0.28

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.78
  - @ripple-ts/language-server@0.3.78

## 2.0.27

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.77
  - @tsrx/typescript-plugin@0.3.77

## 2.0.26

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.76
  - @tsrx/typescript-plugin@0.3.76

## 2.0.25

### Patch Changes

- [`078b033`](https://github.com/Ripple-TS/ripple/commit/078b033f4ef8024842031c8e0ce34a389b3c9eb0)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix TSRX syntax highlighting
  for directive control-flow keywords in expression positions and editor grammar
  assets. Directives such as `@switch`, `@case`, `@default`, `@empty`, `@pending`,
  `@catch`, and `@else if` now receive consistent keyword coloring, and
  statement-container fences keep directive coloring.

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.75
  - @tsrx/typescript-plugin@0.3.75

## 2.0.24

### Patch Changes

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Support braceless `@if`
  directive JSX output in editor grammars.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Fix TSRX grammar and
  highlighting for direct template control-flow output in function statement
  containers, and treat `@{` as a bracket opener.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Use the regular editor text
  color for plain JSX text and inline `<code>` contents in TSRX files, without
  embedded JSX tag scopes leaking into text children.

- [#1199](https://github.com/Ripple-TS/ripple/pull/1199)
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)
  Thanks [@trueadm](https://github.com/trueadm)! - Update TSRX TextMate
  highlighting for template fences and JSX control-flow directives.

- Updated dependencies
  [[`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649),
  [`5d33325`](https://github.com/Ripple-TS/ripple/commit/5d3332564109d228af5e02c0f68ca4a318766649)]:
  - @tsrx/typescript-plugin@0.3.74
  - @ripple-ts/language-server@0.3.74

## 2.0.23

### Patch Changes

- [#1198](https://github.com/Ripple-TS/ripple/pull/1198)
  [`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)
  Thanks [@trueadm](https://github.com/trueadm)! - Remove the unused namespaced
  TSX island feature and React bridge package.

- Updated dependencies
  [[`1de66b8`](https://github.com/Ripple-TS/ripple/commit/1de66b8f851849597b6078dab7af2699e49b0e21)]:
  - @tsrx/typescript-plugin@0.3.73
  - @ripple-ts/language-server@0.3.73

## 2.0.22

### Patch Changes

- Updated dependencies
  [[`0ea87fb`](https://github.com/Ripple-TS/ripple/commit/0ea87fb3cbef21c3c00d63cc2a1f3c9f34d01c24)]:
  - @ripple-ts/language-server@0.3.72
  - @tsrx/typescript-plugin@0.3.72

## 2.0.21

### Patch Changes

- [#1181](https://github.com/Ripple-TS/ripple/pull/1181)
  [`0574e73`](https://github.com/Ripple-TS/ripple/commit/0574e73830a549f515cef6aa8c0a1e38c79b06cc)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Highlight TSRX style
  expressions as embedded CSS in expression contexts.

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.71
  - @ripple-ts/language-server@0.3.71

## 2.0.20

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.70
  - @tsrx/typescript-plugin@0.3.70

## 2.0.19

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.69
  - @tsrx/typescript-plugin@0.3.69

## 2.0.18

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.68
  - @ripple-ts/language-server@0.3.68

## 2.0.17

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.67
  - @tsrx/typescript-plugin@0.3.67

## 2.0.16

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.66
  - @ripple-ts/language-server@0.3.66

## 2.0.15

### Patch Changes

- [`c7aea34`](https://github.com/Ripple-TS/ripple/commit/c7aea34f65f712f9659e3578ae73328fc4e34761)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Highlight TSRX and TSX
  expression islands inside parenthesized arrow returns.

- [`418658c`](https://github.com/Ripple-TS/ripple/commit/418658c96b38d62e3c260d4b8c7d481272a41753)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix highlighting after
  multi-line self-closing TSX tags with TSRX attribute expressions.

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.65
  - @tsrx/typescript-plugin@0.3.65

## 2.0.14

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.64
  - @tsrx/typescript-plugin@0.3.64

## 2.0.13

### Patch Changes

- [#1153](https://github.com/Ripple-TS/ripple/pull/1153)
  [`9df9fe3`](https://github.com/Ripple-TS/ripple/commit/9df9fe3a2d26978e69172db84994ac496761cd04)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Fix to_ts output for nested
  `<tsrx>` islands inside `<tsx>` blocks.

  Type JSX expression values as `TSRXElement` so IntelliSense reports assigned
  TSX/TSRX fragments as renderable values instead of `void`.

  Fix TextMate highlighting for nested `<tsrx>` and `<tsx>` tags inside JSX
  expression containers.

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.63
  - @tsrx/typescript-plugin@0.3.63

## 2.0.12

### Patch Changes

- Updated dependencies
  [[`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035),
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035),
  [`0e8baf2`](https://github.com/Ripple-TS/ripple/commit/0e8baf278e4105ae019929138956938cd5189035)]:
  - @ripple-ts/language-server@0.3.62
  - @tsrx/typescript-plugin@0.3.62

## 2.0.11

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.61
  - @tsrx/react@0.2.11
  - @tsrx/ripple@0.1.11
  - @tsrx/typescript-plugin@0.3.61

## 2.0.10

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.60
  - @tsrx/react@0.2.10
  - @tsrx/ripple@0.1.10
  - @tsrx/typescript-plugin@0.3.60

## 2.0.9

### Patch Changes

- Updated dependencies
  [[`b1d6de0`](https://github.com/Ripple-TS/ripple/commit/b1d6de05912aca4cf40af68f291851eda706140c)]:
  - @tsrx/react@0.2.9
  - @ripple-ts/language-server@0.3.59
  - @tsrx/ripple@0.1.9
  - @tsrx/typescript-plugin@0.3.59

## 2.0.8

### Patch Changes

- Updated dependencies
  [[`165703c`](https://github.com/Ripple-TS/ripple/commit/165703c588b52f3dc0d26c06187f21700d448693),
  [`632dff5`](https://github.com/Ripple-TS/ripple/commit/632dff50ab970186b6a5b19950d1ae775cd27145)]:
  - @tsrx/react@0.2.8
  - @tsrx/ripple@0.1.8
  - @tsrx/typescript-plugin@0.3.58
  - @ripple-ts/language-server@0.3.58

## 2.0.7

### Patch Changes

- Updated dependencies
  [[`2b1f746`](https://github.com/Ripple-TS/ripple/commit/2b1f7469ab31713140a5baf912a19fa8eedb9234)]:
  - @tsrx/react@0.2.7
  - @ripple-ts/language-server@0.3.57
  - @tsrx/ripple@0.1.7
  - @tsrx/typescript-plugin@0.3.57

## 2.0.6

### Patch Changes

- [`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Republish version with the
  new publish.yaml workflow

- Updated dependencies
  [[`a59ccb8`](https://github.com/Ripple-TS/ripple/commit/a59ccb83b91257bf34fca2ba1415e77d1f815a7b)]:
  - @tsrx/react@0.2.6
  - @ripple-ts/language-server@0.3.56
  - @tsrx/ripple@0.1.6
  - @tsrx/typescript-plugin@0.3.56

## 2.0.5

### Patch Changes

- [#1116](https://github.com/Ripple-TS/ripple/pull/1116)
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Highlight shorthand fragments
  and TSX islands with TSX syntax.

- Updated dependencies
  [[`de27e18`](https://github.com/Ripple-TS/ripple/commit/de27e182d002ea736aee992acca4cbf9873a307d),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`1256569`](https://github.com/Ripple-TS/ripple/commit/12565695efaa3a4ad429245807721ea671c2ecb5),
  [`18b4aef`](https://github.com/Ripple-TS/ripple/commit/18b4aefa8127e56a9f1b3058da2d4d2172551579)]:
  - @tsrx/react@0.2.5
  - @ripple-ts/language-server@0.3.55
  - @tsrx/ripple@0.1.5
  - @tsrx/typescript-plugin@0.3.55

## 2.0.4

### Patch Changes

- Updated dependencies
  [[`3e84758`](https://github.com/Ripple-TS/ripple/commit/3e847588027d6254c3999a87c717e9d58fb55a26)]:
  - @tsrx/react@0.2.4
  - @ripple-ts/language-server@0.3.54
  - @tsrx/ripple@0.1.4
  - @tsrx/typescript-plugin@0.3.54

## 2.0.3

### Patch Changes

- Updated dependencies
  [[`4f360f0`](https://github.com/Ripple-TS/ripple/commit/4f360f008edf61492cf85afa646c797c80a73f22),
  [`c042672`](https://github.com/Ripple-TS/ripple/commit/c04267255d35945753ca8090006622c96fa0a14f),
  [`2ae792c`](https://github.com/Ripple-TS/ripple/commit/2ae792cdca7d466e552a330ea965cefec2b1f5a5)]:
  - @tsrx/react@0.2.3
  - @tsrx/ripple@0.1.3
  - @ripple-ts/language-server@0.3.53
  - @tsrx/typescript-plugin@0.3.53

## 2.0.2

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.52
  - @tsrx/react@0.2.2
  - @tsrx/ripple@0.1.2
  - @tsrx/typescript-plugin@0.3.52

## 2.0.1

### Patch Changes

- [`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Patch packages currently
  versioned at 0.3.50 to fix the bump that caused major 1.0.0 release with a minor
  changeset.

- Updated dependencies
  [[`f1b1f94`](https://github.com/Ripple-TS/ripple/commit/f1b1f9475553cbe3632a5cc9794a8f54615c29f2)]:
  - @ripple-ts/language-server@0.3.51
  - @tsrx/typescript-plugin@0.3.51
  - @tsrx/react@0.2.1
  - @tsrx/ripple@0.1.1

## 2.0.0

### Patch Changes

- Updated dependencies
  [[`2a85e9b`](https://github.com/Ripple-TS/ripple/commit/2a85e9bb73f4d82f2bd2273c33735b4dc7b82d5f)]:
  - @tsrx/ripple@0.1.0
  - @tsrx/react@0.2.0
  - @ripple-ts/language-server@0.3.50
  - @tsrx/typescript-plugin@0.3.50

## 1.0.25

### Patch Changes

- Updated dependencies
  [[`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471),
  [`b54a72f`](https://github.com/Ripple-TS/ripple/commit/b54a72f721adb5f08a5bf3e3d006780b7e1eb471)]:
  - @tsrx/ripple@0.0.30
  - @tsrx/react@0.1.22
  - @ripple-ts/language-server@0.3.49
  - @tsrx/typescript-plugin@0.3.49

## 1.0.24

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.48
  - @tsrx/typescript-plugin@0.3.48

## 1.0.23

### Patch Changes

- Updated dependencies
  [[`eae7b40`](https://github.com/Ripple-TS/ripple/commit/eae7b4047f4d8cc7a0278fb48ffe630d73a592c6),
  [`29ac6d7`](https://github.com/Ripple-TS/ripple/commit/29ac6d757b376e4102c4c8c8d3d47f7ae3afdd00),
  [`b34b95a`](https://github.com/Ripple-TS/ripple/commit/b34b95a808ec801109d1818f4d24ae0bbc00f66b),
  [`cf60dba`](https://github.com/Ripple-TS/ripple/commit/cf60dbaf9c6be84d6e95f9c5d66b64d8927494c9),
  [`4cd0986`](https://github.com/Ripple-TS/ripple/commit/4cd0986201e960cd8544d0f789d17a217e93f954),
  [`a960343`](https://github.com/Ripple-TS/ripple/commit/a960343169aee906162211c502b6cc6b74e2a124)]:
  - @tsrx/react@0.1.21
  - @tsrx/ripple@0.0.29
  - @tsrx/typescript-plugin@0.3.47
  - @ripple-ts/language-server@0.3.47

## 1.0.22

### Patch Changes

- Updated dependencies []:
  - @tsrx/typescript-plugin@0.3.46
  - @ripple-ts/language-server@0.3.46
  - @tsrx/react@0.1.20
  - @tsrx/ripple@0.0.28

## 1.0.21

### Patch Changes

- Updated dependencies
  [[`d1acf12`](https://github.com/Ripple-TS/ripple/commit/d1acf129cdd0bf2ee596dbab26ec4df829a33880),
  [`3928ac8`](https://github.com/Ripple-TS/ripple/commit/3928ac8816399f9eccfd40081d480042a9d74030)]:
  - @tsrx/ripple@0.0.27
  - @tsrx/react@0.1.19
  - @ripple-ts/language-server@0.3.45
  - @tsrx/typescript-plugin@0.3.45

## 1.0.20

### Patch Changes

- [#1042](https://github.com/Ripple-TS/ripple/pull/1042)
  [`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f)
  Thanks [@trueadm](https://github.com/trueadm)! - Highlight TSRX template syntax
  inside anonymous component expression blocks.

- Updated dependencies
  [[`f5a3c1b`](https://github.com/Ripple-TS/ripple/commit/f5a3c1b9e915c250c8cd1a7dcf4e80c44abe720f)]:
  - @tsrx/ripple@0.0.26
  - @ripple-ts/language-server@0.3.44
  - @tsrx/react@0.1.18
  - @tsrx/typescript-plugin@0.3.44

## 1.0.19

### Patch Changes

- Updated dependencies
  [[`5c6ee71`](https://github.com/Ripple-TS/ripple/commit/5c6ee71bfd4f5dc443c43eb34e631bb032606faf),
  [`83b19fd`](https://github.com/Ripple-TS/ripple/commit/83b19fd67aa27eb10e93205dd88c61b13ffbc523)]:
  - @tsrx/ripple@0.0.25
  - @ripple-ts/language-server@0.3.43
  - @tsrx/react@0.1.17
  - @tsrx/typescript-plugin@0.3.43

## 1.0.18

### Patch Changes

- Updated dependencies
  [[`b4cc83f`](https://github.com/Ripple-TS/ripple/commit/b4cc83f07d8777d5882d1e853493941a3f6224ae),
  [`4efd806`](https://github.com/Ripple-TS/ripple/commit/4efd8062b7494f88fd7d623403dc6c1b426a0495)]:
  - @tsrx/ripple@0.0.24
  - @tsrx/react@0.1.16
  - @ripple-ts/language-server@0.3.42
  - @tsrx/typescript-plugin@0.3.42

## 1.0.17

### Patch Changes

- Updated dependencies
  [[`76fd362`](https://github.com/Ripple-TS/ripple/commit/76fd3622f3e6432787fadb1a96337541424b25aa)]:
  - @tsrx/react@0.1.15
  - @tsrx/typescript-plugin@0.3.41
  - @ripple-ts/language-server@0.3.41
  - @tsrx/ripple@0.0.23

## 1.0.16

### Patch Changes

- Updated dependencies
  [[`31193f2`](https://github.com/Ripple-TS/ripple/commit/31193f23aa6b6b5b79cd858f57e8aca69cd44b6d)]:
  - @tsrx/ripple@0.0.22
  - @tsrx/react@0.1.14
  - @ripple-ts/language-server@0.3.40
  - @tsrx/typescript-plugin@0.3.40

## 1.0.15

### Patch Changes

- Updated dependencies
  [[`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108),
  [`7832be8`](https://github.com/Ripple-TS/ripple/commit/7832be8d1d2937e7f1005ab79e964329d42e0108)]:
  - @tsrx/react@0.1.13
  - @ripple-ts/language-server@0.3.39
  - @tsrx/ripple@0.0.21
  - @tsrx/typescript-plugin@0.3.39

## 1.0.14

### Patch Changes

- Updated dependencies
  [[`088299c`](https://github.com/Ripple-TS/ripple/commit/088299ce94a6022c017ce2e56c7e1b59bd5973f7),
  [`bce43be`](https://github.com/Ripple-TS/ripple/commit/bce43be304812ca04dd8d196e2439f28ea392237)]:
  - @tsrx/react@0.1.12
  - @tsrx/ripple@0.0.20
  - @ripple-ts/language-server@0.3.38
  - @tsrx/typescript-plugin@0.3.38

## 1.0.13

### Patch Changes

- Updated dependencies
  [[`c631ab0`](https://github.com/Ripple-TS/ripple/commit/c631ab0076b7e2cb30f4998101b54c3a86e78c61)]:
  - @tsrx/react@0.1.11
  - @tsrx/ripple@0.0.19
  - @ripple-ts/language-server@0.3.37
  - @tsrx/typescript-plugin@0.3.37

## 1.0.12

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.36
  - @tsrx/react@0.1.10
  - @tsrx/ripple@0.0.18
  - @tsrx/typescript-plugin@0.3.36

## 1.0.11

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.35
  - @tsrx/react@0.1.9
  - @tsrx/ripple@0.0.17
  - @tsrx/typescript-plugin@0.3.35

## 1.0.10

### Patch Changes

- Updated dependencies
  [[`383feed`](https://github.com/Ripple-TS/ripple/commit/383feed84b09541c0b58992c09816b5a15c2d2d8),
  [`fcd25aa`](https://github.com/Ripple-TS/ripple/commit/fcd25aa549db0d56ccbd596b657b856a5061e20f),
  [`30126c7`](https://github.com/Ripple-TS/ripple/commit/30126c753c3a08809bacd07c8cf2eca84e8f8cbb),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`b8cd7c4`](https://github.com/Ripple-TS/ripple/commit/b8cd7c4195505976995033a8e369502996f345ad),
  [`fee8620`](https://github.com/Ripple-TS/ripple/commit/fee8620fa4e82a7c7e4adb3e434e9db552a3e157),
  [`2fcacb4`](https://github.com/Ripple-TS/ripple/commit/2fcacb471d7780074f92b20c9b394f7650a941bb),
  [`8e2aa8e`](https://github.com/Ripple-TS/ripple/commit/8e2aa8e75678c9ebc9b72055f4da474c82a8e834)]:
  - @tsrx/typescript-plugin@0.3.34
  - @tsrx/react@0.1.8
  - @ripple-ts/language-server@0.3.34
  - @tsrx/ripple@0.0.16

## 1.0.9

### Patch Changes

- Updated dependencies
  [[`a9f706d`](https://github.com/Ripple-TS/ripple/commit/a9f706d6626dc1a9e8505d9ea8f16989b2b024b3)]:
  - @tsrx/react@0.1.7
  - @ripple-ts/language-server@0.3.33
  - @tsrx/ripple@0.0.15
  - @tsrx/typescript-plugin@0.3.33

## 1.0.8

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.32
  - @tsrx/react@0.1.6
  - @tsrx/ripple@0.0.14
  - @tsrx/typescript-plugin@0.3.32

## 1.0.7

### Patch Changes

- Updated dependencies
  [[`079617d`](https://github.com/Ripple-TS/ripple/commit/079617d639569e4cb2c79239011a6b892dbdbb45),
  [`7529e1f`](https://github.com/Ripple-TS/ripple/commit/7529e1fe3f0870319bd3399501fd2eb43c516065)]:
  - @tsrx/typescript-plugin@0.3.31
  - @tsrx/react@0.1.5
  - @ripple-ts/language-server@0.3.31
  - @tsrx/ripple@0.0.13

## 1.0.6

### Patch Changes

- Updated dependencies
  [[`7f59ed8`](https://github.com/Ripple-TS/ripple/commit/7f59ed80d7b44c847fb9eb8bf00d4fe9835c3136)]:
  - @tsrx/ripple@0.0.12
  - @ripple-ts/language-server@0.3.30
  - @tsrx/react@0.1.4
  - @tsrx/typescript-plugin@0.3.30

## 1.0.5

### Patch Changes

- Updated dependencies
  [[`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a),
  [`4543794`](https://github.com/Ripple-TS/ripple/commit/45437944a99decfb4bc56f7171772614a7f5691a)]:
  - @tsrx/react@0.1.3
  - @tsrx/ripple@0.0.11
  - @ripple-ts/language-server@0.3.29
  - @tsrx/typescript-plugin@0.3.29

## 1.0.4

### Patch Changes

- Updated dependencies
  [[`4292598`](https://github.com/Ripple-TS/ripple/commit/42925982e88f48f0af6cc74deeaa3c17bc6657cf),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8),
  [`e4b5555`](https://github.com/Ripple-TS/ripple/commit/e4b5555fb5b1651a2bf1bf232565c7e0e40213b8)]:
  - @tsrx/react@0.1.2
  - @tsrx/ripple@0.0.10
  - @ripple-ts/language-server@0.3.28
  - @tsrx/typescript-plugin@0.3.28

## 1.0.3

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.27
  - @tsrx/typescript-plugin@0.3.27

## 1.0.2

### Patch Changes

- [#916](https://github.com/Ripple-TS/ripple/pull/916)
  [`5b01246`](https://github.com/Ripple-TS/ripple/commit/5b01246b8e1a3a3c7c9da294f3ebda8c73af3ee7)
  Thanks [@trueadm](https://github.com/trueadm)! - Rename the TypeScript plugin
  package to `@tsrx/typescript-plugin` and update local consumers, templates, and
  playgrounds to use the new package name.

- Updated dependencies
  [[`5b01246`](https://github.com/Ripple-TS/ripple/commit/5b01246b8e1a3a3c7c9da294f3ebda8c73af3ee7),
  [`5b01246`](https://github.com/Ripple-TS/ripple/commit/5b01246b8e1a3a3c7c9da294f3ebda8c73af3ee7),
  [`68d80f8`](https://github.com/Ripple-TS/ripple/commit/68d80f8c7a6398692e00497b90cb3d0ba981aea3),
  [`fab49f7`](https://github.com/Ripple-TS/ripple/commit/fab49f7da8ec13c981f1c7b3102703d0c349fc1e)]:
  - @tsrx/typescript-plugin@0.3.26
  - @ripple-ts/language-server@0.3.26
  - @tsrx/react@0.1.1
  - @tsrx/ripple@0.0.9

## 1.0.1

### Patch Changes

- Updated dependencies
  [[`316cba1`](https://github.com/Ripple-TS/ripple/commit/316cba18614e5ef59dce15e0de6e720eb922955f)]:
  - @tsrx/ripple@0.0.8
  - @ripple-ts/language-server@1.0.1
  - @ripple-ts/typescript-plugin@1.0.1

## 1.0.0

### Patch Changes

- Updated dependencies
  [[`f82f95f`](https://github.com/Ripple-TS/ripple/commit/f82f95fcf99aa58be086c69a37ed0e5b170e1a76),
  [`1856b0f`](https://github.com/Ripple-TS/ripple/commit/1856b0f2df681b501253ebb8d8314b84fceb822b)]:
  - @tsrx/react@0.1.0
  - @ripple-ts/language-server@1.0.0
  - @tsrx/ripple@0.0.7
  - @ripple-ts/typescript-plugin@1.0.0

## 0.3.25

### Patch Changes

- Updated dependencies
  [[`0babf74`](https://github.com/Ripple-TS/ripple/commit/0babf745f0bdfe04a70d8f19730097007c4f1705)]:
  - @tsrx/react@0.0.7
  - @ripple-ts/typescript-plugin@0.3.25
  - @ripple-ts/language-server@0.3.25

## 0.3.24

### Patch Changes

- Updated dependencies
  [[`01b4ed6`](https://github.com/Ripple-TS/ripple/commit/01b4ed663f1deb9306ad401d02dbec0f5d27cdc5)]:
  - @tsrx/react@0.0.6
  - @ripple-ts/typescript-plugin@0.3.24
  - @ripple-ts/language-server@0.3.24

## 0.3.23

### Patch Changes

- Updated dependencies
  [[`73ceaac`](https://github.com/Ripple-TS/ripple/commit/73ceaacd029fb634a62252abdda59ab5f2bec15d)]:
  - @tsrx/ripple@0.0.6
  - @ripple-ts/language-server@0.3.23
  - @tsrx/react@0.0.5
  - @ripple-ts/typescript-plugin@0.3.23

## 0.3.22

### Patch Changes

- Updated dependencies []:
  - @ripple-ts/language-server@0.3.22
  - @ripple-ts/typescript-plugin@0.3.22

## 0.3.21

### Patch Changes

- Updated dependencies
  [[`34d64e5`](https://github.com/Ripple-TS/ripple/commit/34d64e5028aee91a22a1cd1d8490c1c64105a7cd),
  [`34d64e5`](https://github.com/Ripple-TS/ripple/commit/34d64e5028aee91a22a1cd1d8490c1c64105a7cd)]:
  - @tsrx/react@0.0.4
  - @ripple-ts/typescript-plugin@0.3.21
  - @ripple-ts/language-server@0.3.21

## 0.3.20

### Patch Changes

- Updated dependencies
  [[`1e34bbd`](https://github.com/Ripple-TS/ripple/commit/1e34bbd762bc931c34e562bf100aeb103aa45368)]:
  - @tsrx/react@0.0.3
  - @ripple-ts/typescript-plugin@0.3.20
  - @ripple-ts/language-server@0.3.20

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
  - @ripple-ts/language-server@0.3.19
  - @ripple-ts/typescript-plugin@0.3.19

## 0.3.18

### Patch Changes

- [`8505b28`](https://github.com/Ripple-TS/ripple/commit/8505b28aec7859cde39c8200929627fac902f7f4)
  Thanks [@trueadm](https://github.com/trueadm)! - Warn when TypeScript Native
  Preview (TS Go) is enabled in local workspace settings for projects that contain
  `.tsrx` modules.

- Updated dependencies
  [[`4cb69cc`](https://github.com/Ripple-TS/ripple/commit/4cb69cc780d48c26493e3144006caf4b11df8e1d)]:
  - @tsrx/react@0.0.2
  - @ripple-ts/typescript-plugin@0.3.18
  - @ripple-ts/language-server@0.3.18

## 0.3.17

### Patch Changes

- Updated dependencies []:
  - @tsrx/ripple@0.0.5
  - @ripple-ts/language-server@0.3.17
  - @ripple-ts/typescript-plugin@0.3.17

## 0.3.16

### Patch Changes

- Updated dependencies []:
  - @tsrx/ripple@0.0.4
  - @ripple-ts/language-server@0.3.16
  - @ripple-ts/typescript-plugin@0.3.16

## 0.3.15

### Patch Changes

- Updated dependencies
  [[`a14097a`](https://github.com/Ripple-TS/ripple/commit/a14097a688ad85c236a6619cef527c78787ab367)]:
  - @tsrx/ripple@0.0.3
  - @ripple-ts/language-server@0.3.15
  - @ripple-ts/typescript-plugin@0.3.15

## 0.3.14

### Patch Changes

- Updated dependencies
  [[`228f1bb`](https://github.com/Ripple-TS/ripple/commit/228f1bb36cd3e8506c422ed0997164bf5a0b5fe2)]:
  - @tsrx/ripple@0.0.2
  - @ripple-ts/language-server@0.3.14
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
  [[`4eb4d68`](https://github.com/Ripple-TS/ripple/commit/4eb4d6851573d771d65f1e85b1b442ad3cdc53d2),
  [`48af856`](https://github.com/Ripple-TS/ripple/commit/48af85678d5e1b32bb1c5e3fbb2fb07498bc88a3),
  [`6e11177`](https://github.com/Ripple-TS/ripple/commit/6e111778cae4e7d9876e51e293520f0859eb5890)]:
  - ripple@0.3.13
  - @ripple-ts/language-server@0.3.13
  - @ripple-ts/typescript-plugin@0.3.13

## 0.3.12

### Patch Changes

- [#859](https://github.com/Ripple-TS/ripple/pull/859)
  [`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)
  Thanks [@trueadm](https://github.com/trueadm)! - Make the VS Code language label
  display as TSRX while preserving the existing `ripple` language id and both
  `.ripple` and `.tsrx` file associations.

- Updated dependencies
  [[`cdd31ba`](https://github.com/Ripple-TS/ripple/commit/cdd31ba4c07ce504b01d56533e19a6ba37879f5a)]:
  - @ripple-ts/typescript-plugin@0.3.12
  - @ripple-ts/language-server@0.3.12
  - ripple@0.3.12

## 0.3.11

### Patch Changes

- Updated dependencies
  [[`6792c70`](https://github.com/Ripple-TS/ripple/commit/6792c700db30ec0c25077bf8892753f18eddc5cc),
  [`f2624a6`](https://github.com/Ripple-TS/ripple/commit/f2624a6596479480c47317ea3030863214a6e2b3),
  [`13323dd`](https://github.com/Ripple-TS/ripple/commit/13323dddbcb68e1e8e373142884a7c54fbb76cd7)]:
  - ripple@0.3.11
  - @ripple-ts/language-server@0.3.11
  - @ripple-ts/typescript-plugin@0.3.11

## 0.3.10

### Patch Changes

- Updated dependencies
  [[`aef1253`](https://github.com/Ripple-TS/ripple/commit/aef1253dd79c067a8358172d502dc21d8a9a9085)]:
  - ripple@0.3.10
  - @ripple-ts/language-server@0.3.10
  - @ripple-ts/typescript-plugin@0.3.10

## 0.3.9

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.9
  - @ripple-ts/language-server@0.3.9
  - @ripple-ts/typescript-plugin@0.3.9

## 0.3.8

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.8
  - @ripple-ts/language-server@0.3.8
  - @ripple-ts/typescript-plugin@0.3.8

## 0.3.7

### Patch Changes

- Updated dependencies
  [[`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117),
  [`9ca9310`](https://github.com/Ripple-TS/ripple/commit/9ca9310550a800f4435821ed84b24bdd4f243117)]:
  - ripple@0.3.7
  - @ripple-ts/language-server@0.3.7
  - @ripple-ts/typescript-plugin@0.3.7

## 0.3.6

### Patch Changes

- Updated dependencies []:
  - ripple@0.3.6
  - @ripple-ts/language-server@0.3.6
  - @ripple-ts/typescript-plugin@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies
  [[`218a72c`](https://github.com/Ripple-TS/ripple/commit/218a72c3e663910636eec1d065c58afe30813c84)]:
  - ripple@0.3.5
  - @ripple-ts/language-server@0.3.5
  - @ripple-ts/typescript-plugin@0.3.5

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
  - @ripple-ts/language-server@0.3.4
  - @ripple-ts/typescript-plugin@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies
  [[`cd1073f`](https://github.com/Ripple-TS/ripple/commit/cd1073f7cc8085c8b200ada4faf77b2c35b10c6c)]:
  - ripple@0.3.3
  - @ripple-ts/language-server@0.3.3
  - @ripple-ts/typescript-plugin@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies
  [[`42524c9`](https://github.com/Ripple-TS/ripple/commit/42524c9551b1950d7f7a0336ce396fc312b6fe51)]:
  - ripple@0.3.2
  - @ripple-ts/language-server@0.3.2
  - @ripple-ts/typescript-plugin@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies
  [[`87c2078`](https://github.com/Ripple-TS/ripple/commit/87c20780f6f6f7339cf94b9a9d08e028533df0a2)]:
  - ripple@0.3.1
  - @ripple-ts/language-server@0.3.1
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
  [[`61271cb`](https://github.com/Ripple-TS/ripple/commit/61271cb1c4777f2ab9093c6c89a5ad771ec98b7d),
  [`21dd402`](https://github.com/Ripple-TS/ripple/commit/21dd4029d7e027a0706cb133b09530a722feb73d),
  [`c2dbefe`](https://github.com/Ripple-TS/ripple/commit/c2dbefe5645c0c4f6e0ff4dc00d9c4de81616667),
  [`74a10cc`](https://github.com/Ripple-TS/ripple/commit/74a10cc5701962cd7c72b144d59b35ecb76263a3)]:
  - ripple@0.3.0
  - @ripple-ts/typescript-plugin@0.3.0
  - @ripple-ts/language-server@0.3.0

## 0.0.91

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
  - @ripple-ts/language-server@0.2.216
  - @ripple-ts/typescript-plugin@0.2.216

## 0.0.90

### Patch Changes

- Updated dependencies
  [[`a9ecda4`](https://github.com/Ripple-TS/ripple/commit/a9ecda4e3f29e3b934d9f5ee80d55c059ba36ebe),
  [`6653c5c`](https://github.com/Ripple-TS/ripple/commit/6653c5cebfbd4dce129906a25686ef9c63dc592a),
  [`307dcf3`](https://github.com/Ripple-TS/ripple/commit/307dcf30f27dae987a19a59508cc2593c839eda3)]:
  - ripple@0.2.215
  - @ripple-ts/language-server@0.2.215
  - @ripple-ts/typescript-plugin@0.2.215

## 0.0.89

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.214
  - @ripple-ts/language-server@0.2.214
  - @ripple-ts/typescript-plugin@0.2.214

## 0.0.88

### Patch Changes

- Updated dependencies
  [[`6c1c21c`](https://github.com/Ripple-TS/ripple/commit/6c1c21ce8225ea7e9820be16626e68b5156c8f5e)]:
  - @ripple-ts/language-server@0.2.213
  - ripple@0.2.213
  - @ripple-ts/typescript-plugin@0.2.213

## 0.0.87

### Patch Changes

- Updated dependencies []:
  - ripple@0.2.212
  - @ripple-ts/language-server@0.2.212
  - @ripple-ts/typescript-plugin@0.2.212

See https://github.com/Ripple-TS/ripple/releases
