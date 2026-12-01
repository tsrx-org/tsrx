---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, a host element's child `@switch` in a `@try` body that has a
`@catch`, in a `@catch` body without `@pending`, in a `@pending` body, and in
the JSX that an object-form component's `setup` returns
(`defineVaporComponent({ setup() { return <p>@switch …</p>; } })`, also
`['setup']`; one behind a TypeScript cast, a spread or a getter isn't seen) now
renders as `v-if` / `v-else-if` elements with a `computed` that picks the case,
as one in a component function has since 0.5.0. The shared lowering put the
`switch` in an expression child, which vue-jsx-vapor renders with `setNodes`,
which doesn't hydrate: hydrating a `@try` or `@catch` body's case, or an object
`setup`'s, threw `Cannot read properties of null (reading 'nodeType')` or
`No current hydration node was found`, and the page stopped updating. And in
each of these places the case rendered again, components and all, whenever what
the `switch` read changed, even when it picked the same case. Now those cases
hydrate, the case stays mounted while it stays picked, and a throw in the
`switch` still goes to the `@catch` around it.

As in a component function, the `switch` now runs where an `@if` in the same
place evaluates its condition: after the attribute expressions of the elements
before it, rather than before them. That only shows if one of those expressions
has a side effect the `switch` reads.

What doesn't change: a `@try` body beside `@pending` with no `@catch` renders as
`Suspense`'s slot and keeps the shared lowering; a `@catch` body beside
`@pending` is a component of its own and was already lowered; and nothing with
`@pending` hydrates yet (#1442's remainder), so there only the client's re-mount
is fixed. When the `switch` throws as the server renders, hydrating that page
still reports a mismatch, as before. A `@switch` that is a body's whole output,
rather than an element's child, keeps the shared lowering, as one that is a
component's whole output does
([#1400](https://github.com/tsrx-org/tsrx/issues/1400)); so does one in a render
function that `setup` returns.

The `computed` is declared in the body, after its statements, and lives as long
as one render of the body. A `@try` body, and a `@catch` body without
`@pending`, renders again after a reset and, as before, when what its statements
read changes; a `@pending` body and an object `setup` run once each time they
mount.

Every lowered `@switch` now runs its `computed` through `instance_computed`, new
in `@tsrx/vue-runtime` (`@tsrx/vue-runtime/instance-computed`, re-exported as
`@tsrx/vue/instance-computed`, a module of its own so that an app without `@try`
doesn't bundle the boundary runtime), which runs the getter as vue-jsx-vapor
runs an expression child: with the component instance that was current when the
`computed` was made, and in an effect scope of its own under the one that was
current then, which stops when the getter runs again, so a watcher the
discriminant makes lives until the next run, as it did in the shared lowering,
and a throw from its cleanup goes where a throw in the discriminant goes. When
something the getter read changes, Vue runs it again as an effect that read it
checks whether to run, before that effect makes its instance current, so the
getter ran with no current instance. Since 0.5.0, a `@switch` in a component
function, a `TsrxScope`'s content or a `VaporFor` row whose discriminant or a
case test called `inject()`, also through another module's composable such as
vue-router's `useRoute()`, read `undefined` after the first update and showed
the wrong case, and one that called `useAttrs()` threw. Now they follow their
value wherever the `@switch` lowers, and hydrate. With
`runtimeImports: 'direct'`, the compiled output imports `instance_computed` from
`@tsrx/vue-runtime/instance-computed`, so the app needs the `@tsrx/vue-runtime`
released with this `@tsrx/vue`. Where Vue's build doesn't export its instance
setters (its CommonJS build, which a Node server renders with),
`instance_computed` is a plain `computed`, as before; a server runs the `switch`
once. A Vue with the Vapor renderer but without those setters gets a warning in
development.
