---
'@tsrx/vue': patch
---

On the Vue target, a `@try` with `@pending` and no `@catch` among an element's
children now renders its `Suspense` as a child component, as a `@try` with
`@catch` renders its boundary, rather than as an expression child.
vue-jsx-vapor renders an expression child through a text placeholder, which
can't hydrate a component: a page that server-rendered one stopped with `No
current hydration node was found`, and nothing in the component updated
afterwards. Among a fragment's children it stays an expression child. Vue's
`Suspense` still needs `vaporInteropPlugin` on the app that hydrates.
