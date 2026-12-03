---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, an `@if` or `@switch` branch that renders through `TsrxScope` (a branch with setup statements) now applies a custom directive its component registered itself, such as `v-paint` with `Object.assign(App, { directives: { paint } })`. vue-jsx-vapor resolves a directive against the instance current where the JSX holding it starts, which in such a branch was the scope: it warned `Failed to resolve directive: paint` and the directive did nothing, on the client and as the branch hydrated.

The compiler now keeps the instance current where the JSX around the branch starts (`scope_owner`, new in `@tsrx/vue-runtime/scope`), and the branch resolves the directive with it where and when the JSX that uses it renders (`owner_directive`), as the binding vue-jsx-vapor applies in place of resolving it (`vPaint`). So the branch resolves it as the same JSX does without the scope: in inline slot content, the author's directive rather than the slot component's; in a render prop, the calling component's; and also inside a `@try` body or a loop's row.

A directive keeps resolving in the branch, as before, when the module already has a binding of that name (`vPaint`), when another directive name in the branch maps to the same binding (`v-foo-bar` beside `v-fooBar`), when vue-jsx-vapor applies the name itself (`v-PAINT`, a capital second letter), or when the binding would reach JSX that renders apart: a component or helper declared in the branch, a render prop another component calls, a class member, a parameter's default, or JSX in an expression in a component's children (`<Caller>{<b v-paint />}</Caller>`), which renders in that component's slot.
