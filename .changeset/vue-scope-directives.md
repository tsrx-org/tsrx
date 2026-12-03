---
'@tsrx/vue': patch
---

On the Vue target, an `@if` or `@switch` branch that renders through `TsrxScope` (a branch with setup statements) or `TsrxFragmentScope` now applies a custom directive its component registered itself, such as `v-paint` with `Object.assign(App, { directives: { paint } })`. vue-jsx-vapor resolves a directive against the instance current where the JSX holding it starts, which in such a branch was the scope: it warned `Failed to resolve directive: paint` and the directive did nothing, on the client and as the branch hydrated. The compiler now declares `const vPaint = resolveDirective('paint')` at the start of the component (or other function) whose JSX holds the branch, which vue-jsx-vapor applies in place of resolving the directive in the branch. So the branch resolves the directive as the rest of the component does: in slot content, the author's directive rather than the slot component's, and also inside a `@try` body or a loop's row. A module that already has a binding of that name (`vPaint`) keeps it, as before.

The directive now resolves once, when the component renders, as the component's other directives do, rather than each time the branch mounts: a directive registered nowhere now warns once at that point, even if the branch never shows.
