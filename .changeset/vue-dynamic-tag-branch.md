---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, an element's `@if` branch that is a dynamic tag (`<{tag}>`) with another expression child right beside it, such as `{user.name}`, now renders as a `v-if` / `v-else-if` / `v-else` element through a new `TsrxFragmentScope` from `@tsrx/vue-runtime`, as a branch with setup statements already does through `TsrxScope`. The branch used to render again, components and all, whenever what the condition read changed, even when the condition stayed true; it now stays mounted while the condition holds, and still follows the tag. Server-rendered markup of such a branch with an element tag now hydrates: it reported `No current hydration node was found` and stopped updating, and one the server didn't render never appeared. The server markup is the same, except that an `@else if` chain with such a branch no longer wraps its later branches in fragment markers. A branch with nothing beside it but elements, another `@if` or a ternary, one that holds a `<slot>`, a string `ref` or a custom directive, and one outside a host element keep the shared lowering.
