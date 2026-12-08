---
'@tsrx/vue-runtime': patch
---

A `@switch` in an element no longer follows what only a cleanup of its last run
reads. A discriminant can register one, such as a composable that calls
`onScopeDispose(() => changes.value++)`. When the `@switch` ran again, `changes`
became something it follows. It then ran again when `changes` changed later, and
because the cleanup writes it, it could run over and over, until Vue stopped it with
"Maximum recursive updates exceeded". A ref that the discriminant itself reads is
still followed, also by `count.value++`.
