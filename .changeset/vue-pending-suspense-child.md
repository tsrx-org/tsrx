---
'@tsrx/vue': patch
---

On the Vue target, a `@try` with `@pending` and no `@catch` among an element's
or fragment's children now renders its `Suspense` as a child component, as a
`@try` with `@catch` renders its boundary, rather than as an expression child.
vue-jsx-vapor renders an expression child through a text placeholder, which
can't hydrate a component: a page that server-rendered one stopped with `No
current hydration node was found`, and the body no longer updated. Vue's
`Suspense` still needs `vaporInteropPlugin` on the app that hydrates.
