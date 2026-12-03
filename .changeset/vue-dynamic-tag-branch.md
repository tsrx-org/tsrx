---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, an element's `@if` branch that is a dynamic tag (`<{tag}>`) now renders through a new `TsrxFragmentScope` from `@tsrx/vue-runtime` when vue-jsx-vapor would render the `@if` in one effect with a neighbouring expression child, such as `{user.name}` right after it (directly, or past authored ternaries).

When each branch of that `@if` is one element, a component, or such a dynamic tag, the `@if` now renders as `v-if` / `v-else-if` / `v-else` elements. The dynamic tag branch then stays mounted while its condition holds, where it used to render again, components and all, whenever what the condition read changed, and it still follows the tag. Server-rendered markup with an element tag now hydrates; it used to report `No current hydration node was found` and stop updating. The server markup is the same, except that such an `@else if` chain no longer wraps its later branches in fragment markers.

Not fixed:
- An `@if` whose other branch is text or several nodes stays a choice in that effect. Its dynamic tag branch still renders again and doesn't hydrate, as before.
- A component-valued tag still doesn't hydrate.

These keep the previous lowering:
- a branch with no plain expression child in its run of expression children;
- a branch holding a `<slot>`, a `ref` that may be a string, or a custom directive;
- a branch outside a host element.
