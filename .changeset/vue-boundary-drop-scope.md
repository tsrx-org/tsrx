---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` body that throws as it renders, or whose component
throws as it is set up, now goes with its effects when the `@catch` replaces it.
What the body set up before the throw kept running beside the `@catch`: a
`@switch` in it went on evaluating and mounting components into detached DOM
as its discriminant changed, a watcher in one of its components kept firing,
and a later throw from them went to the app's error handler or replaced the
error the `@catch` shows. Inside a pending `Suspense`, the dropped body is
paused instead and stopped once the `Suspense` resolves, so an async component
in it that the `Suspense` waits for is still counted down.
