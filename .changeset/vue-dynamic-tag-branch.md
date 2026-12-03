---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, an element's `@if` branch that is a dynamic tag (`<{tag}>`) now renders through a new `TsrxFragmentScope` from `@tsrx/vue-runtime` when it sits in an element with no element child, beside an expression child such as `{user.name}` (directly, or past authored ternaries). In such an element, vue-jsx-vapor renders the `@if` and that expression in one effect.

When each branch of that `@if` is one element, a component, or such a dynamic tag, the `@if` now renders as `v-if` / `v-else-if` / `v-else` elements. The dynamic tag branch then stays mounted while its condition holds, where it used to render again, components and all, whenever what the condition read changed, and it still follows the tag. Server-rendered markup with an element tag now hydrates; it used to report `No current hydration node was found` and stop updating. The server markup is the same, except that such an `@else if` chain no longer wraps its later branches in fragment markers.

Not fixed:
- An `@if` whose other branch is text or several nodes stays a choice in that effect. Its dynamic tag branch still renders again and doesn't hydrate, as before.
- A component-valued tag in such an element still doesn't hydrate, as on main.

These keep the previous lowering:
- a branch in an element that has an element child (an element, a fragment, a `@switch`, or an `@if` that renders as `v-if` elements), where the `@if` is already a `createIf` of its own;
- a branch with no plain expression child in its run of expression children;
- a branch holding a `<slot>`, a `ref` that may be a string, or a custom directive;
- a branch outside a host element.
