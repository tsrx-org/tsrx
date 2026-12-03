---
'@tsrx/vue': patch
---

On the Vue target, a `@try` body beside `@pending` without `@catch` that is only
an `@if` or a `@switch` now follows its condition. That body is `Suspense`'s
default slot, which `Suspense` calls once, so the branch or case it picked first
stayed, client-only and after hydration. Now its branches render as `v-if` /
`v-else-if` / `v-else` elements in a fragment, as a host element's child choice
already does: the branch switches when the choice does, stays mounted (with its
state) while it stays chosen, and hydrates the branch the server rendered, which
the server now renders between `<!--[-->` markers. A branch or case with setup
statements runs them once each time it mounts, through `TsrxScope`. A two-way
`@if` whose branch is a fragment is one `createIf` around the choice. A chain of
`@else if`, or a `@switch`, with a branch or case that can't take a `v-if` (a
fragment), a fragment branch beside an empty one, a branch that is an element
with a `v-` directive of its own, a `<template>` or Vue's `<Fragment>` (also
after setup statements), a branch
that calls an owner function such as `useAttrs`, and a loop keep the branch they
picked first, as before.
