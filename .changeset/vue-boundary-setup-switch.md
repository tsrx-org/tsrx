---
'@tsrx/vue': patch
---

On the Vue target, a host element's child `@switch` in a `@try`, `@catch` or
`@pending` body, and one in the JSX that an object-form component's `setup`
returns (`defineVaporComponent({ setup() { return <p>@switch …</p>; } })`, also
`['setup']`; one behind a TypeScript cast, a spread or a getter isn't seen), now
renders as `v-if` / `v-else-if` elements with a `computed` that picks the case,
as one in a component function has since 0.5.0. The shared lowering put the
`switch` in an expression child, which vue-jsx-vapor renders with `setNodes`,
which doesn't hydrate: hydrating the server's case threw
`Cannot read properties of null (reading 'nodeType')` or
`No current hydration node was found`, and the page stopped updating. The case
also rendered again, components and all, whenever what the `switch` read
changed, even when it picked the same case. Now the server's case hydrates, the
case stays mounted while it stays picked, and a throw in the `switch` still goes
to the `@catch` around it. (A `@pending` body's `@switch` gets the same
lowering; the server renders a `@catch` body only when the `@try` body throws as
it renders. When the `switch` itself throws as the server renders, hydrating
that page still reports a mismatch, as before.)

The `computed` is declared in the body, after its statements, and lives as long
as one render of the body: a `@try` body, and a `@catch` body without
`@pending`, renders again after a reset and, as before, when what its statements
read changes; a `@pending` body, a `@catch` body beside one (a component of its
own) and an object `setup` run once each time they mount. A `@switch` that is a
body's whole output, rather than an element's child, keeps the shared lowering,
as one that is a component's whole output does
([#1400](https://github.com/tsrx-org/tsrx/issues/1400)); so does one in a render
function that `setup` returns.
