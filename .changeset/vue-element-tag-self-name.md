---
'@tsrx/core': patch
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, a dynamic tag (`<{tag}>`) whose value is a string naming an HTML element now renders on the client what the server and a production build render, when the component rendering it is named after that element. vue-jsx-vapor resolves a string tag against the component that renders it, by that component's own name first, so in development `function Button() @{ <{tag}> }` with `tag` `'button'` (or `Section` with `<{'section'}>`, or a component that renders such a tag in its slot content) rendered the component instead: without end, or one nested level for slot content and for a component whose own recursion stops. A minified build has no component names, so there the string already rendered the element. A `ref` on the tag now receives the element in development too.

The compiler wraps a dynamic tag's value in `element_tag` from the new `@tsrx/vue-runtime/element-tag` module (also `@tsrx/vue/element-tag`). When the string matches the rendering component's own name, it resolves as Vue does for a component without a name: a component registered under that name (the component's own `components`, then the app's) renders that registration; otherwise the string comes back in upper case, which Vue doesn't resolve and an HTML document treats as the same element. Everything else is unchanged: a component value, a string that resolves to a component by registration alone, a string that isn't an HTML element name (`'tree-item'` in `TreeItem`, SVG names), and the server markup.

Not fixed: a component whose own name is the upper-case name too (`A` with `'a'`, `H1` with `'h1'`), and a custom-element wrapper named after its element (`MyWidget` rendering `<{'my-widget'}>`), still render themselves in development, as before.

`@tsrx/core`: a platform `dynamicFactory` with `renderBlock: true` can now also take `name`, `source` and `local`; the alias is then `const TsrxDynamic_N = <local>(expr);`.
