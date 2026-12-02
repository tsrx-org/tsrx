---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` body that throws as it renders, or whose component
throws as it is set up, now goes with its effects when the `@catch` replaces it.
What the body set up before the throw kept running beside the `@catch`: a
`@switch` in it went on evaluating and mounting components into detached DOM
as its discriminant changed, a watcher in one of its components kept firing,
and a later throw from them went to the app's error handler or replaced the
error the `@catch` shows. Inside a pending `Suspense`, the body's own effects
are paused instead, and it goes when the boundary renders again or unmounts,
so an async component in it that the `Suspense` waits for is still counted
down; its components' own effects run until then, as before.
