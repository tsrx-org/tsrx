---
'@tsrx/vue': patch
---

On the Vue target, a component's nested children destructured from its props
in a nested block, such as `const { children: kids } = props;` in a `@catch`
body (with or without `@pending`), a `@try` body or an `@if` branch, now render.
Only a destructuring at the top of the component's body read the default slot
that vue-jsx-vapor passes nested children through, so `kids` was the
`children` prop, which is empty then, and the children rendered nothing. A
default (`{ children: kids = 'none' }`) still applies when there are no
children, and a `props` the block declares itself isn't the component's. Only a
`const` counts there: a `let` the block assigns renders what it holds. A
binding in a type (`typeof kids`, a mapped type's key) now stays as written,
also at the top of the body, where it became an invalid read of the slot.
