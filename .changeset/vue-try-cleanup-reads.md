---
'@tsrx/vue-runtime': patch
---

A `@try` no longer renders again when a ref changes that only a cleanup of what it
removed read. A component in the `@catch` with an `onScopeDispose` callback such as
`() => open.value--` made a reset set up the new body twice. One in the body made the
`@catch` render again when `open` changed later.
