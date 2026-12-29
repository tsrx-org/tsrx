# @tsrx/turbopack-plugin-react

Turbopack integration for compiling `@tsrx/react` `.tsrx` files in Next.js 16.2 or
later.

## Installation

```bash
pnpm add @tsrx/react react react-dom
pnpm add -D @tsrx/turbopack-plugin-react next
```

## Usage

```ts
import tsrxReactTurbopack from '@tsrx/turbopack-plugin-react';

export default tsrxReactTurbopack({ reactStrictMode: true });
```

The helper installs Turbopack rules that compile `.tsrx` modules with
`@tsrx/react` and return the result as `*.tsx` so Next's React pipeline can finish
the JSX transform. Sibling-scoped `<style>` blocks (each styles its siblings and
everything below them) are emitted through a sibling `?tsrx-css&lang.css` import
and handed back to Turbopack as a `*.css` module, so Next links the stylesheet
into the page.

A project without an `app` (or `src/app`) folder can only import global CSS from
`pages/_app`, but Next exempts `data:` URLs, so there the CSS is imported as a
`data:` URL. Source maps and CSS errors then show a name such as `data:5c868d`
instead of the component's file. The helper looks for the folder when Next starts:
if you remove it, restart `next dev`.

Run Next in the project's own folder: the helper looks in the folder where Next is
started. With `next dev ./web`, a project with an `app` folder gets `data:` URLs
too, and a project without one still fails if the outer folder is a Next project
with an `app` folder.

Before Next 16.3, a CSS edit reloads the whole page if its CSS is a `data:` URL
and it uses `next/dynamic`.

A module that starts with `'use client'` is imported through a small module that
keeps the directive and re-exports the compiled component, so Next can create the
client reference for it.

A `'use server'` `.tsrx` module imported by a client component fails when the
action runs, with "Could not parse module '…/actions.tsrx.tsx', file not found".
Import the actions in a server component and pass them down, define them inline in
a server component, or write the actions file as `.ts`.

It also adds `.tsrx` to `turbopack.resolveExtensions`.

## Options

Pass Next.js config as the first argument. The second argument is optional:

- `runtimeImports`: helper import mode (`'compiler'` by default, or `'direct'` for
  standalone runtime imports).
- `platform`: optional override/fallback for the compile-time platform. Normally
  the helper reads `tsrx.platform` from Next's `typescript.tsconfigPath` or the
  nearest tsconfig under the Turbopack root. An override must match tsconfig.
- `tsconfig`: optional config-path override when the Next config does not select
  the desired TypeScript project.

When a platform is selected, the helper installs replacement rules for all three
exact flags in both TSRX output and ordinary application JavaScript/TypeScript
modules.

```ts
export default tsrxReactTurbopack({}, { runtimeImports: 'direct' });
```

When using `runtimeImports: 'direct'`, install the runtime as a direct production
dependency of the package that owns the compiled modules:

```bash
pnpm add @tsrx/react-runtime
```

The helper only emits bare `@tsrx/react-runtime/*` imports and does not provide
the runtime package.
