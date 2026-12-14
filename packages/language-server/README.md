# @tsrx/language-server

[![npm version](https://img.shields.io/npm/v/%40tsrx%2Flanguage-server?logo=npm)](https://www.npmjs.com/package/@tsrx/language-server)
[![npm downloads](https://img.shields.io/npm/dm/%40tsrx%2Flanguage-server?logo=npm&label=downloads)](https://www.npmjs.com/package/@tsrx/language-server)

Language Server Protocol implementation for `.tsrx` files. It uses Volar and
TypeScript to provide diagnostics, completions, hover information, navigation,
document symbols, code folding, highlighting, and automatic closing tags. It
formats `.tsrx` files with the project's Prettier (see [Formatting](#formatting)).

The language server resolves the compiler selected by the active TypeScript
project, so the same tooling works with React, Preact, Solid, Vue, Ripple, Octane,
and third-party TSRX targets. Ripple-runtime API completions are only enabled when
the file is compiled by the Ripple target.

## Installation

```bash
npm install --global @tsrx/language-server
# or
pnpm add --global @tsrx/language-server
```

Start the server over stdio:

```bash
tsrx-language-server --stdio
```

It can also be run without a global installation:

```bash
npx @tsrx/language-server --stdio
# or
pnpm dlx @tsrx/language-server --stdio
```

Configure your editor's LSP client for `*.tsrx` files with the language ID `tsrx`.

## Which TypeScript it uses

When the editor does not choose a backend, the server runs the `classic` backend,
which needs a `typescript` package. On the `native` backend (TypeScript 7) and the
`plugin` backend (which VS Code uses), it loads no TypeScript and searches for
none.

On the `classic` backend, it uses the first `typescript` it finds:

1. The `typescript.tsdk` initialization option, when the editor passes one: the
   `lib` folder of a TypeScript installation. The `typescript` package folder
   above it works too. When the folder does not contain TypeScript, the server
   shows a warning that names the folder, and goes on to the next step.
2. The project's: `node_modules/typescript` in each open workspace folder and its
   parent folders, the way Node finds a package. The first folder that has one
   wins. When the editor names no folder, the server searches from the folder it
   was started in.
3. The one next to the server: `node_modules/typescript` from the server's own
   folder up.

Any version below 7 works. `typescript` is an optional peer dependency, so npm and
pnpm do not install one with the server. Install it in the project:

```bash
npm install -D typescript
# or
pnpm add -D typescript
```

When the server does not find `typescript`, or finds TypeScript 7, it still starts
and shows one warning that says what it found and what to do. `.tsrx` files then
do not get type checking, hover or completions. TSRX compile errors, CSS in
`<style>`, the outline, code folding, formatting and closing tags still work.

To use another TypeScript than the one it finds, pass that TypeScript's `lib`
folder:

```jsonc
// LSP initialize params
{
  "initializationOptions": {
    "typescript": { "tsdk": "/path/to/node_modules/typescript/lib" },
  },
}
```

### TypeScript 7

TypeScript 7's npm package is the native compiler and has no JavaScript API, so
the `classic` backend cannot run it. For `.tsrx` files on TypeScript 7:

1. Install TypeScript `7.1.0-dev.20260923.1` or newer and
   [`@tsrx/content-mapper`](https://github.com/tsrx-org/tsrx/tree/main/packages/content-mapper)
   in the project, and declare the mapper in `tsconfig.json`:

   ```jsonc
   {
     "tsrx": { "compiler": "@tsrx/react" },
     "contentMappers": [
       { "package": "@tsrx/content-mapper", "extensions": [".tsrx"] },
     ],
   }
   ```

2. Have the editor run TypeScript 7's language server, `tsc --lsp --stdio`, for
   `.tsrx` files, with the initialization option `runExternalCode: true`. It
   serves types, hover, completions and errors, TSRX compile errors included.
3. Run this server next to it with `--typescript-backend=native`, for what
   TypeScript 7 does not do: CSS in `<style>`, the outline, code folding,
   formatting and closing tags. It loads no TypeScript in that mode.

## TypeScript backends

The server runs beside one of two TypeScript backends. Never run both on the same
file.

- `classic` (default): the server hosts TypeScript itself through Volar and serves
  every feature for `.tsrx` files, including type-aware ones. Which TypeScript it
  hosts: [Which TypeScript it uses](#which-typescript-it-uses).
- `native`: TypeScript 7 owns every TypeScript feature for `.tsrx` files through
  [`@tsrx/content-mapper`](https://github.com/tsrx-org/tsrx/tree/main/packages/content-mapper)
  (diagnostics including TSRX compile errors, hover, completions, signature help,
  definitions, references, rename, code actions, auto-import, inlay hints,
  semantic tokens). The TSRX server is slimmed down to what TypeScript does not
  own: TSRX snippet completions (Ripple-gated), CSS in `<style>` blocks, document
  symbols, auto-closing tags, CSS-class hover and definition, and keyword
  highlights. `volar-service-typescript` is never loaded in this mode.
- `plugin`: the editor's own tsserver owns every TypeScript feature for `.tsrx`
  files through `@tsrx/typescript-plugin` (VS Code on TypeScript 5.9 or 6, where
  the extension hands the plugin to VS Code's tsserver). The server is as slim as
  on `native` but also reports the TSRX compile errors, which a tsserver plugin
  cannot.

Select the backend with a command-line flag or an initialization option (the flag
wins):

```bash
tsrx-language-server --stdio --typescript-backend=native
```

```jsonc
// LSP initialize params
{ "initializationOptions": { "typescriptBackend": "native" } }
// or, on the classic backend, the TypeScript to host:
{ "initializationOptions": { "typescript": { "tsdk": "/path/to/node_modules/typescript/lib" } } }
```

Use `native` only when the same editor also runs TypeScript 7's language server
with `initializationOptions.runExternalCode: true` and the project declares the
content mapper in `tsconfig.json`; otherwise `.tsrx` files get no type
information. The VS Code extension selects the backend for you. VS Code users can
install the
[TSRX Syntax for VS Code](https://marketplace.visualstudio.com/items?itemName=TSRX.tsrx-vscode-plugin),
which bundles and starts this server automatically. Zed users can install the
[TSRX extension for Zed](https://zed.dev/extensions/tsrx), which also starts this
server automatically.

## Formatting

The server formats `.tsrx` files (`textDocument/formatting`, and
`textDocument/rangeFormatting` for a selection or a paste) with the project's own
`prettier` and
[`@tsrx/prettier-plugin`](https://github.com/tsrx-org/tsrx/tree/main/packages/prettier-plugin),
on every backend.

1. Install both in the project:

   ```bash
   npm install -D prettier @tsrx/prettier-plugin
   # or
   pnpm add -D prettier @tsrx/prettier-plugin
   ```

2. Run your editor's format command (whole file or selection), or turn on format
   on save or on paste.

How it formats:

- The server bundles no Prettier. It uses the project's copy, so the editor gives
  the same result as the project's `prettier` command. Prettier 3.6 or newer is
  necessary (the plugin's peer range).
- The server looks for both packages in the `node_modules` folders above the file,
  and nowhere else (not `NODE_PATH`).
- The server adds the plugin and the `tsrx` parser itself. A `.tsrx` file formats
  even when the Prettier config does not list the plugin. The `prettier` command
  still needs the plugin in the config.
- The Prettier config (`.prettierrc` or another config file), `.editorconfig`, and
  the nearest `.prettierignore` apply, as on the command line. The editor's tab
  size and its choice of tabs or spaces apply only when the project has no
  Prettier config and no `.editorconfig`.

When formatting cannot run:

- **A package is missing, or Prettier is older than 3.6:** the server returns no
  edits. It shows a message once per project (`window/showMessage`), for example:

  > To format .tsrx files, TSRX needs prettier and @tsrx/prettier-plugin in this
  > project. To install them, run: npm install -D prettier @tsrx/prettier-plugin

  The install command matches the project's package manager, from the nearest
  lockfile (pnpm, Yarn, Bun or npm; npm without a lockfile).

  The server does not send an error response, because with format on save the
  editor would report a failure on every save.

- **Prettier cannot parse the file**, which happens while you type: the server
  returns no edits and writes the error to its log only.

To turn formatting off, set `tsrx.format.enable` to `false`. The server reads it
through `workspace/configuration`.

Other formatters for `.tsrx` files return no edits:

- **TypeScript 7** (`tsc --lsp`) always offers a formatter for content-mapped
  files such as `.tsrx`, and a content mapper cannot turn it off yet
  ([microsoft/TypeScript#64579](https://github.com/microsoft/TypeScript/issues/64579)).
  In an editor that runs `tsc --lsp` for `.tsrx` files, choose the TSRX language
  server as the formatter.
- **VS Code's own TypeScript** (5.9 or 6) offers no `.tsrx` formatter, unless
  `js/ts.format.enabled` is set in the settings.

In VS Code, TSRX is the default formatter for `.tsrx` files, so neither gets in
the way.

## Closing tags

When you type the `>` that ends an opening tag, the server inserts the closing tag
after the cursor: `<div>` becomes `<div></div>`. It does not close a void element
such as `<br>`, a self-closing tag such as `<div />`, or a tag that is already
closed.

Editors ask for the closing tag in one of two ways:

- **On-type formatting** (`textDocument/onTypeFormatting`), with `>` as the only
  trigger character. A text edit cannot move the cursor, so the cursor stays
  between the tags only in an editor that keeps it before text inserted at the
  cursor. Zed 1.17 or newer, Neovim and JetBrains IDEs do. The READMEs of the TSRX
  plugins for
  [Zed](https://github.com/tsrx-org/tsrx/tree/main/packages/zed-plugin#closing-tags),
  [Neovim](https://github.com/tsrx-org/tsrx/tree/main/packages/nvim-plugin#closing-tags),
  [Sublime Text](https://github.com/tsrx-org/tsrx/tree/main/packages/sublime-text-plugin#closing-tags)
  and
  [JetBrains IDEs](https://github.com/tsrx-org/tsrx/tree/main/packages/intellij-plugin#closing-tags)
  say what each editor needs.
- **Volar's `volar/client/autoInsert` request**, which the VS Code extension
  sends. The server answers with a snippet (`$0</div>`) that puts the cursor
  between the tags.

To turn closing tags off, set `tsrx.autoClosingTags.enabled` to `false`. The
server reads it through `workspace/configuration`.

An editor that closes tags another way sets the `closeTagsOnType` initialization
option to `false`. The server then offers no on-type formatting, so the editor
does not get a second closing tag. The VS Code extension does this, because VS
Code's TypeScript closes the tags, or on TypeScript 7 the extension sends
`volar/client/autoInsert`:

```jsonc
// LSP initialize params
{ "initializationOptions": { "closeTagsOnType": false } }
```

## Move to module worker

In an Octane project, the code actions at the cursor in a `.tsrx` file include
"Move to module worker" (kind `refactor.move.moduleWorker`). In a Strong module,
it moves the handler, `useEffect`, `useMemo` callback or render region at the
cursor into an export of the file's `module worker` block, and calls that export
in its place. With a selection, it moves what is at the selection's start.

Octane's compiler decides what can move and writes the edits: the server calls the
`moveToWorker` export of `octane/compiler`, from the same Octane package as the
`octane/compiler/volar` it compiles the file with. An Octane release that does not
export `moveToWorker` gets no action.

When a worker would not help, or the move would change what the code does, the
action is shown disabled, with Octane's reason, in editors that show disabled code
actions (`textDocument.codeAction.disabledSupport`). The moved code is awaited, so
the code after it runs later: the action is a refactor the author runs, never a
quick fix, and "fix all" and code actions on save never apply it.

## Restarts after package changes

When a `package.json` or a lockfile changes (`pnpm install`, for example), the
server must restart to load the TSRX compiler again. It waits until these files
have stopped changing for a second, and at most ten seconds.

Dev servers and builds write files under `node_modules` and framework build
directories (`.next`, `.nuxt`, `.output`, `.svelte-kit`, `.turbo`, `.vercel`) all
the time, so a file there restarts the server only when it shows that an install
finished: the file a package manager writes at the end of an install
(`node_modules/.modules.yaml`, `.package-lock.json`, `.yarn-state.yml` or
`.yarn-integrity`), or the `package.json` of a package installed directly in a
`node_modules` folder. A lockfile alone is not enough: `git pull` can change it
before the install that changes the compiler. Paths are read relative to the
workspace folder. By default the server exits with code 0, and the editor must
start it again.

On the `plugin` and `native` backends, the server watches only `.tsrx` files, JSON
files, lockfiles and these install files: the editor's TypeScript reads the
TypeScript and JavaScript sources.

An editor that can restart the server itself sets the `restartNotification`
initialization option. The server then sends a `tsrx/restartServer` notification
and keeps running until the editor stops it (`shutdown`, then `exit`) and starts
it again. The VS Code extension does this:

```jsonc
// LSP initialize params
{ "initializationOptions": { "restartNotification": true } }
```

## More

See the [TSRX documentation](https://tsrx.dev/) and
[`@tsrx/typescript-plugin`](https://github.com/tsrx-org/tsrx/tree/main/packages/typescript-plugin)
for target compiler selection and TypeScript configuration, and
[`@tsrx/content-mapper`'s `ROLLOUT.md`](https://github.com/tsrx-org/tsrx/blob/main/packages/content-mapper/ROLLOUT.md)
for the migration, rollback and default-backend decision behind the two backends.
