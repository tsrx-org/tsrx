---
'@tsrx/vue': patch
---

On the Vue target, a `@catch` body of a `@try` that also has `@pending` now
renders the component's nested children. That body renders through a helper
component, which gets the bindings it reads as props, and `{props.children}`
there read the props, not the default slot vue-jsx-vapor passes nested children
in: it rendered nothing. A `children` prop read only there also fell through to
the component's root element as an attribute. The component now passes the
helper its slots and its `children` prop, and the helper reads them as the
component does, also when it renders another such helper.

A binding that body reads whose name has a `_` after its leading underscores,
or is only underscores (`my_value`, `_`), now reaches it: vue-jsx-vapor read the
`_` as the start of modifiers and passed `my_value` as `my`. A binding named
`key`, `ref`, `$x` or `__proto__` still doesn't, and a prop other than
`children` read only in that body still falls through to the root element.

In a component's own body too, `props.children` as the target of a
destructuring assignment (`[props.children] = list`), behind a type assertion
(`(props.children as any) = value`) or of `delete props?.children` is now left
as written; it was rewritten as a read, which isn't a valid target. And a
component inside another of the same name no longer hides the outer one's
nested children from a read of them inside it: each takes its own name for its
slots.
