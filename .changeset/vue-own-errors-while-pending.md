---
'@tsrx/vue-runtime': patch
---

On Vue, an error a `@try` body's own inline code throws while an enclosing `Suspense` is still pending, such as from a prop or text expression that updates, now shows that `@try`'s `@catch` once the `Suspense` stops waiting. Before, it went past the `@try`, to the next `@try` out or to `app.config.errorHandler`, and the body kept its last output: for example a `@try` beside an async component that an outer `@pending` still waits for. The `@catch` replaces the body as the `Suspense` resolves, or goes back to the branch it was showing; swapping earlier could unmount a component the `Suspense` waits for (an async component inside an element of the body, or a nested suspensible `Suspense`) and leave it waiting for good. If the `@try` goes away first, as when the `Suspense` replaces the branch it is in, the error goes with it. The inner boundary of a `@try` with `@pending` still hands such an error to the `@catch` around its `Suspense`, as before.
