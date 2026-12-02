---
'@tsrx/vue': patch
---

On the Vue target, a prop that only a `@catch` body beside `@pending` reads no
longer falls through to the component's root element as an attribute
(`<Card label="L" />` put `label="L"` on the root). vue-jsx-vapor declares the
props a component reads in its own body, and that `@catch` body renders through
a helper component. The component now reads each such prop once in its setup
(`props.label;`), as the same body without `@pending` would have read it
inline, so it is declared; the read runs untracked and doesn't render anything
again. A prop whose name has a `-` (`props['data-tone']`) is left as an
attribute, which the body still reads, since Vue would camelize a declared one;
so is its camelized name (`props.dataTone`) when the body reads both. Reads
inside a type don't count, and `<props.Tag />` does.
