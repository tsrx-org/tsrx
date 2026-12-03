---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, an element's `@if` branch that is a dynamic tag (`<{tag}>`) now renders as a `v-if` / `v-else-if` / `v-else` element through a new `TsrxFragmentScope` from `@tsrx/vue-runtime`, as a branch with setup statements already does through `TsrxScope`. Beside another expression child, such as `{user.name}`, the branch used to render again, components and all, whenever what the condition read changed, even when the condition stayed true; it now stays mounted while the condition holds, and still follows the tag. Server-rendered markup now hydrates: a branch beside an expression child reported `No current hydration node was found` and stopped updating, and one the server didn't render never appeared or threw reading `insertBefore`. The server markup is the same, except that an `@else if` chain with such a branch no longer wraps its later branches in fragment markers.
