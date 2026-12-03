---
'@tsrx/vue': patch
---

On the Vue target, an element's `@if` branch that renders several nodes (`<><Counter /><b /></>`), static text (`<>offline</>`), or either of them after setup statements, now renders through `TsrxFragmentScope` when the element has no element child and has an expression child such as `{user.name}`. In such an element, vue-jsx-vapor renders the `@if` and the expression child, with any text or other choices between them, in one `setNodes` call, which evaluates the `@if` as a plain value.

When every branch of the `@if` renders that way or is one element, the `@if` renders as `v-if` / `v-else-if` / `v-else` elements. The branch then stays mounted while its condition holds, where it used to render again, components and all, whenever anything its condition read changed, even while the condition held (#1402). Server-rendered markup now hydrates in every state, where it used to report `No current hydration node was found` and stop updating. The server markup is the same, except that a branch with setup statements, and a later branch of an `@else if` chain, lose one pair of fragment markers. A dynamic tag branch (`<{tag}>`) with setup statements, right beside an expression child, now scopes too.

Not fixed:

- A branch with an expression child of its own at the top (`<>{user.name}</>`, `<><b /> {count}</>`) keeps the previous lowering, and so does the rest of its `@if`: vue-jsx-vapor renders such a child with `createNodes`, which doesn't take the server's nodes.
- Hydration still drops static text beside an expression child (`Welcome back, {user.name}` hydrates as `Ann`), with or without an `@if`; that is vue-jsx-vapor's `setNodes`. With text between such an `@if` and the expression child, the markup now hydrates and updates but loses that text, where it used to keep the text and stop updating.
- A dynamic tag branch still scopes only right beside an expression child, as before.

These keep the previous lowering, since in a scope they would resolve against the scope instead of the component rendering them: a branch holding a `<slot>`, a `ref` that may be a string, a callback `ref` that takes the refs object, a custom directive, a component tag bound to a string, or a call to `inject` or `provide`; and every such branch in a module that uses `onErrorCaptured`, whose hook would see the branch's errors as a child's. So do a branch outside a host element, and one in an element with an element child (an element, a `@try`, an `@if` that already renders as `v-if` elements) or with no expression child other than choices, where the `@if` is a `createIf` of its own.
