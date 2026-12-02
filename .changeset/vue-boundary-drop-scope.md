---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` body that throws as it renders, or whose component
throws as it is set up, now goes with its effects when the `@catch` replaces it.
What the body set up before the throw kept running beside the `@catch`: a
`@switch` in it went on evaluating and mounting components into detached DOM
as its discriminant changed, a watcher in one of its components kept firing,
and a later throw from them went to the app's error handler or replaced the
error the `@catch` shows. Its components now unmount, and what their unmount
hooks throw goes on to the next `@try` out, or the app's handler, as for other
content a `@catch` replaces. Inside a pending `Suspense` the body still runs
until the boundary renders again or unmounts, as before: an async component in
it that the `Suspense` waits for has to settle first.
