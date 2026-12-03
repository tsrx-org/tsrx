---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` body that throws as it renders, or whose component
throws as it is set up, now goes with its effects when the `@catch` replaces it,
in the flush after that render. What the body set up before the throw kept
running beside the `@catch`: a `@switch` in it went on evaluating and mounting
components into detached DOM as its discriminant changed, a watcher in one of
its components kept firing, content it teleported stayed in the `Teleport`
target and kept updating, and a later throw from them went to the app's error
handler or replaced the error the `@catch` shows. Its components now unmount
after their `onMounted` has run, as before, and what their unmount or
deactivate hooks throw goes on to the next `@try` out, or the app's handler,
as for other content a `@catch` replaces. An async-setup component in the body,
under a `Suspense` that has already resolved, mounts once its setup settles
before the body stops. When one render drops a body and another body inside
it, what stopping the inner one throws goes on past the outer `@catch` too.
Inside a pending `Suspense` the body still runs until the boundary renders
again or unmounts, as before: an async component in it that the `Suspense`
waits for has to settle first.
