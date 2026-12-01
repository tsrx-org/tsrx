---
'@tsrx/vue': patch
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

A `@switch` whose discriminant or a case test needs the component as the current
instance now keeps the shared lowering, in a component function, a `TsrxScope`'s
content and a `VaporFor` row's element too. That is one that calls an owner
function (`useAttrs`, `useSlots`, `getCurrentInstance` and the others the
`TsrxScope` guard lists), `inject`, `hasInjectionContext`, `useId`,
`getCurrentScope`, `effectScope`, `effect`, a watcher or a lifecycle hook,
directly, through an alias (an import or a `const`), through a function of the
module whose parameters or body call one when it runs, or by passing such a
function to a call, or one that reads `currentInstance`; a function the
expression only holds, without calling it, doesn't count. Vue runs a `computed`
getter again with no current instance or effect scope, so since 0.5.0 such a
`switch` in a component function threw (`useAttrs()`), or warned and read
`undefined` (`inject()`) or `''` (`useId()`), after the first update, and showed
the wrong case. A `switch` kept this way has the shared lowering's limits: it
doesn't hydrate, it renders its case again on each change it reads, and a case's
setup statements run in the component, again on each such change, as before
0.5.0. These aren't seen: a composable of another module that calls one
(`useRoute()`), a method of an object, and a function taken out of Vue's
namespace by destructuring; call such a composable in the component's setup and
switch on what it returned. A `@switch` that is a whole `VaporFor` row isn't
checked, as before.
