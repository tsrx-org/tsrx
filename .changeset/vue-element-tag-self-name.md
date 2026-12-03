---
'@tsrx/core': patch
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, a dynamic tag (`<{tag}>`) whose value is a string naming an HTML or SVG element now renders that element on the client when the component rendering it is named after it. vue-jsx-vapor resolves a string tag against the component that renders it, by that component's own name first, so `function Button() @{ <{tag}> }` with `tag` `'button'` (or `Section` with `<{'section'}>`, or a component that renders such a tag in its slot content) rendered itself until the stack ran out, where the server renders the element. A `ref` on the tag now receives the element.

The compiler wraps a dynamic tag's value in `element_tag` from the new `@tsrx/vue-runtime/element-tag` module (also `@tsrx/vue/element-tag`), which returns such a string in upper case, a name Vue doesn't resolve and the DOM treats as the same element. Nothing else changes: a component value, a string that a component registers by name (`components: { Button: Local }`), and a string that isn't an element name (`'tree-item'` in `TreeItem`) render as before, and the server markup is the same. `svg` and `math` are left out, since Vapor picks their namespace from the lower-case name.

`@tsrx/core`: a platform `dynamicFactory` with `renderBlock: true` can now also take `name` and `source`; the alias is then `const TsrxDynamic_N = _tsrx_dynamic(expr);`.
