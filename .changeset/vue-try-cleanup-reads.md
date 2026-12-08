---
'@tsrx/vue-runtime': patch
---

A `@try` no longer follows what a cleanup of the content it removes reads, as with
`v-if`.

- With `onScopeDispose(() => open.value--)` in a component in the `@catch`, a reset set
  up the new body twice. With it in a component in the body, the `@catch` was set up
  twice.
- With it in both, a body that failed set up the `@catch` again and again. In
  development Vue stopped that with "Maximum recursive updates exceeded", and `reset`
  did nothing afterwards. A production build has no such limit.
- A cleanup that only read a ref made what the `@try` shows render again when that ref
  changed later.
