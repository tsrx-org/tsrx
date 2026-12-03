---
'@tsrx/hono': patch
---

With Hono's server compiler (`@tsrx/hono`, `tsrxHono({ mode: 'server' })`), a `@pending` body now runs only while the `@try` body suspends, and a throw in it reaches `@catch` (#1310). It renders as a `TsrxTryBody` fallback, as on React and Preact. Before, it ran in the parent's render every time, even when nothing suspended, and a throw in it skipped the same `@try`'s `@catch`: it failed the render, unless an enclosing `@catch` caught it. Hook calls in the body, such as `useContext`, now run in `TsrxTryBody`, so they see providers that the same component renders around the `@try`. A body that uses `await` stays inline.

The server output now renders a `@try … @pending` through `Suspense` from the new `@tsrx/hono/suspense`, which wraps Hono's server `Suspense` and renders the same HTML. Hono's `Suspense` renders its children before its fallback, and when the fallback fails it rejects without waiting for them, so a child that rejected later went unhandled, which ends a Node.js process. That already happened with a `@pending` body whose async component rejects; a `@pending` body that throws would have made it common. A child's rejection is now handled in those cases.

The DOM compiler (`@tsrx/hono/dom`) is unchanged: Hono's DOM renderer can't render a `Suspense` fallback component that throws, so there the body still runs on every render.
