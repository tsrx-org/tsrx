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
`Cannot read properties of null (reading 'nodeType')` was logged. A `children`
prop of text next to other text was dropped. The outlet takes the server's nodes
and wires them up.

The outlet renders the default slot when the caller passes nested children, even
ones that render nothing, and the `children` prop otherwise, as before, and sets
the children up where it renders them. A destructured default still applies when
the prop is `undefined`. The prop renders through a new `children_prop` helper
from `@tsrx/vue-runtime`, which hydrates the text or nothing it usually is: a
string, number, bigint, symbol or other object that isn't a node or a component,
or an array of those, renders as one text node (an empty string as an empty one,
where the server renders nothing, as before), and `null`, `undefined` or a
boolean as nothing. A node or a component passed as the prop still doesn't
hydrate, as before. Three differences for a slot function passed through
`v-slots`: one that returns a string or a number rather than nodes now fails to
mount (`Failed to execute 'insertBefore'`), as with Vue's own `<slot>`, where
the old form rendered it as text; one that returns `null` or `undefined` now
wins over a `children` prop too, where `??` fell back to the prop; and the
outlet calls it with a props object, where the old form called it with no
arguments, so a default for its first parameter no longer applies.

The compiler uses the outlet where it renders this component's slot, on the
client and on the server: in the component's own output (JSX in an expression
child included), in an immediately called function, in an `@if` branch or a
`@switch` case (a `TsrxScope` around the outlet gets the component's slots), and
in a keyed `@for` row, as a host element's child, also one inside another
component's children. A read in a function that renders elsewhere (a callback
given to `.map()` or to another component, a `v-slots` function, a generator, an
async function, a class field), in a function or an expression inside another
component's children, in JSX in an attribute, or in a `@try`, `@catch` or
`@pending` body keeps the old form: an outlet there could render another
component's slot, which it did on the server. Those reads still don't hydrate.
Neither does an outlet inside an expression child that vue-jsx-vapor renders
with `setNodes`, such as `{(() => <p>{props.children}</p>)()}`. A read that is a
fragment's child, such as the component's whole output (`<>{props.children}</>`)
or `<Fragment>`'s, keeps the old form too. So does one in an element whose
content is text (`<textarea>`, `<title>`, `<script>`, `<style>` and the like),
where the outlet's markers would show, and one that is a component's child
(`<Card>{props.children}</Card>`): the component could render it in such an
element, and a capitalised tag can hold such a name (`<{tag}>`, or `<Tag>` after
`const Tag = 'textarea'`), which vue-jsx-vapor renders as that element. Children
forwarded that way still don't hydrate. Nested children that render nothing on
the server, such as a false condition, now hydrate with a
`Hydration node mismatch` warning and then follow their condition, where they
hydrated without one but never showed when it turned true: vue-jsx-vapor's
server build renders the outlet's fallback for them and its client build
doesn't.

The server markup changes when the caller passes no nested children: the prop,
or nothing, is wrapped in the outlet's fallback markers (`<!--(-->…<!--)-->`),
and an array of text renders as one text node. A new client hydrates the old
markup too, except a text `children` prop next to other text, which the old
server rendered as one text node, and an array holding nothing or another array
(`[null, 1]`, `[1, [2]]`), which hydrates the right text with a
`Hydration children mismatch` warning. While servers and clients from before and
after this change are both deployed, a client from before it hydrating a page a
new server rendered shows a `children` prop's text twice, and its nested
children stay without their handlers, as before.
