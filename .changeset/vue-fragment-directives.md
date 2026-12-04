---
'@tsrx/vue': patch
---

On the Vue target, an element's `@if` branch of several nodes or text (#1596), or a dynamic tag branch (#1589), that applies a custom directive now renders through `TsrxFragmentScope` like the same branch without one, when the scope resolves the directive with the component rendering the branch (#1595). It used to keep the previous lowering: beside an expression child it rendered again, components and all, whenever what that expression read changed (#1402), and server markup for it stopped hydrating. The directive is still the component's own (`directives: { paint }`), the app's, or a binding named after it.

The branch keeps the previous lowering where the scope would resolve the directive against itself: when the element sits in a component's children (slot content), when the module already uses the binding vue-jsx-vapor would apply in the directive's place (`vPaint` for `v-paint`), when another directive in the branch maps to that binding (`v-foo-bar` beside `v-fooBar`), when the name has a capital second letter, or when a function in the branch (a render prop, for one) holds the directive.
