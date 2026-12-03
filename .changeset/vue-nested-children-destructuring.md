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
children, and a `props` the block declares itself isn't the component's. In a
nested block only a `const` counts: a `let` the block assigns renders what it
holds. `typeof kids` in a type now stays a type, also at the top of the body,
where it became an invalid read of the slot.
