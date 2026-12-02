---
'@tsrx/vue': minor
---

On the Vue target, a prop that only a `@catch` body beside `@pending` reads is
now a declared prop, as it is when the same body has no `@pending`. It no
longer falls through to the component's root element as an attribute
(`<Card label="L" />` put `label="L"` on the root). vue-jsx-vapor declares the
props a component reads in its own body, and that `@catch` body renders through
a helper component. The component now reads each such prop once in its setup
(`props.label;`), as the same body without `@pending` would have read it
inline, so it is declared; the read runs untracked and doesn't render anything
again. A prop whose name has a `-` (`props['data-tone']`) is left as an
attribute, which the body still reads, since Vue would camelize a declared one;
so is its camelized name (`props.dataTone`) when the body reads both. The names
Vue reserves (`key`, `ref`), names starting with `$`, Vue's own `__v_` flags
and the names every object has (`props.hasOwnProperty('label')`) stay
undeclared, as before. Reads inside a type don't count, and `<props.Tag />`
does.

Migration: such a prop no longer reaches the component's root element or
`useAttrs()`. If the root, or an element given `{...attrs}`, relied on it, as
`class`, `style` or an attribute the component forwards can, pass it
explicitly: `class={props.class}`, `placeholder={props.placeholder}`.
