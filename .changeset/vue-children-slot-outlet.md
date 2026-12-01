---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, a component that renders its children as an element's child
(`<div>{props.children}</div>`, or a destructured `{children}`) now renders them
through a slot outlet, `<slot>`, which Vue hydrates. vue-jsx-vapor rendered the
expression child `_$_Card_slots.default?.() ?? props.children` with `setNodes`,
which doesn't hydrate an element: on a page the server rendered, the nested
children kept the server's nodes but got none of their event handlers or
effects, so a button in them did nothing and their text never updated, and
`Cannot read properties of null (reading 'nodeType')` was logged. The outlet
takes the server's nodes and wires them up.

The outlet renders the default slot when the caller passes nested children and
the `children` prop otherwise, as before, and sets the children up where it
renders them. A destructured default still applies when the prop is
`undefined`. The prop renders through a new `children_prop` helper from
`@tsrx/vue-runtime`, which hydrates the text or nothing it usually is.

The compiler uses the outlet where it renders this component's slot: in the
component's own output, in JSX inside an expression child
(`{open ? <p>{props.children}</p> : null}`), in an `@if` branch (one with setup
statements gives its `TsrxScope` the component's slots), in a keyed `@for` row,
and as another component's children. A read in a function that renders
elsewhere (a callback given to `.map()` or to another component, a `v-slots`
function), in JSX in an attribute, or in a `@try`, `@catch` or `@pending` body
keeps the old form: an outlet there could render another component's slot,
which it did on the server. Those reads still don't hydrate. A read that is the
component's whole output (`<>{props.children}</>`) hydrates with a mismatch, as
before.

The server markup changes when the caller passes no nested children: the prop,
or nothing, is wrapped in the outlet's fallback markers (`<!--(-->…<!--)-->`).
A new client hydrates both the old and the new markup. While servers and
clients from before and after this change are both deployed, a client from
before it hydrating a page a new server rendered shows a `children` prop's text
twice, and its nested children stay without their handlers, as before.
