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
handler or replaced the error the `@catch` shows. Its components unmount after
their `onMounted` has run, as before: the body stops only once each async-setup
component it mounted has settled and mounted, under a `Suspense` that has
already resolved or under a `@pending` of the body that still waits. What
their unmount or deactivate hooks throw goes on to the next `@try` out, or the
app's handler, as for other content a `@catch` replaces; when one render drops
a body and another body inside it, what stopping the inner one throws goes on
past the outer `@catch` too. Inside a pending `Suspense` the body still runs
until the boundary renders again or unmounts, as before: an async component in
it that the `Suspense` waits for has to settle first. A Vue `Suspense` that a
VDOM component in the body renders with `h(Suspense)` is removed the way Vue
removes any `Suspense` still pending, as an `@if` would remove it: a Vapor
async-setup component in it can then run `onUnmounted` without `onMounted`.
