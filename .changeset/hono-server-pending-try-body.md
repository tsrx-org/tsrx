---
'@tsrx/hono': patch
---

With Hono's server compiler (`@tsrx/hono`, `tsrxHono({ mode: 'server' })`), a `@pending` body now runs only while the `@try` body suspends, and a throw in it reaches `@catch` (#1310). It renders as a `TsrxTryBody` fallback, as on React and Preact. Before, it ran in the parent's render every time, even when nothing suspended, and a throw in it skipped the same `@try`'s `@catch`: it failed the render, unless an enclosing `@catch` caught it. Hook calls in the body, such as `useContext`, now run in `TsrxTryBody`, so they see providers that the same component renders around the `@try`. A body that uses `await` stays inline.

The server output now renders a `@try … @pending` through `Suspense` from the new `@tsrx/hono/suspense`, which wraps Hono's server `Suspense` and renders the same HTML. Hono's `Suspense` handles the rejection of a child that is still rendering only once its fallback has rendered and the page reads what it rendered. When the fallback failed, or a boundary around the `Suspense` dropped it, a child that rejected later went unhandled, which ends a Node.js process. A `@pending` body that throws would have made that common; it already happened with an async component in a `@pending` body that rejects, with a `use()` child that rejects while an async `@pending` body renders, and with a `@try … @pending` that an enclosing `@catch` replaces. Those rejections are now handled. Rendered with Hono's DOM renderer, which maps `Suspense` to its DOM `Suspense`, the server output still renders the `@pending` body inline.

The DOM compiler (`@tsrx/hono/dom`) is unchanged: Hono's DOM renderer can't render a `Suspense` fallback component that throws, so there the body still runs on every render.
