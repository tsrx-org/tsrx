---
'@tsrx/vue-runtime': patch
---

On Vue, when a `@try` body's own inline code throws while an enclosing `Suspense` is still pending, and no `@try` further out takes the error (it goes to `app.config.errorHandler`, or an `onErrorCaptured` hook stops it), the `@try` now also shows its `@catch` once the `Suspense` stops waiting, if it is still there, still shows its body, hasn't taken another error, no `KeepAlive` has put it away, and no leave transition is running on the page around it. Before, its body kept its last output. The error itself goes on exactly as before: the hooks and the app handler see it as it comes, an error nothing handles is thrown or logged as before, and a `@try` further out that took it still takes it. If the `@try` throws as it renders, that render shows its `@catch` at once, unless another error reached that render first, it was reset during that render, or a `KeepAlive` has put it away.
