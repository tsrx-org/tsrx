---
'@tsrx/vue': patch
---

On the Vue target, an element's `@if` whose branch renders several nodes (`<><Counter /><b /></>`), static text (`<>offline</>`), or either of them after setup statements, now renders that branch through `TsrxFragmentScope` when the element has no element child and has an expression child such as `{user.name}`. In such an element, vue-jsx-vapor renders the `@if` and that expression in one effect, with any text between them.

When every branch of the `@if` can render that way, or is one element, the `@if` renders as `v-if` / `v-else-if` / `v-else` elements. The branch then stays mounted while its condition holds, where it used to render again, components and all, whenever what the condition or the expression child read changed. Server-rendered markup now hydrates in every state; it used to report `No current hydration node was found` and stop updating. The server markup is the same, except that a branch with setup statements, and a later branch of an `@else if` chain, lose one pair of fragment markers.

The same now holds for a branch that is a dynamic tag (`<{tag}>`) with setup statements, and a dynamic tag branch now scopes in such an element whatever sits between it and the expression child (text, another `@if`), not only when the two are adjacent.

Not fixed:
- A branch with an expression child of its own at the top (`<>{user.name}</>`, `<><b /> {count}</>`) keeps the previous lowering: vue-jsx-vapor renders it with `createNodes`, which doesn't take the server's nodes.
- Hydration still drops static text that sits beside an expression child (`Welcome back, {user.name}` hydrates as `Ann`), with or without an `@if`. That is vue-jsx-vapor's `setNodes`.

These keep the previous lowering, as for a dynamic tag branch: a branch holding a `<slot>`, a `ref` that may be a string, or a custom directive; a branch in an element with an element child, or with no expression child other than choices, where the `@if` is already a `createIf` of its own; and a branch outside a host element.
