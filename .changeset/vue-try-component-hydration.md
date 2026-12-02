---
'@tsrx/vue-runtime': patch
---

On the Vue target, a component that is a `@try` body's whole output
(`@try { <Card n={n.value} /> } @catch …`) now keeps updating after hydration.
The boundary renders such a body again whenever the component's props change,
and shows its `@catch` when it throws on an update, but after hydration it
couldn't put what it rendered in the page: the server's nodes stayed, with no
error or warning, and the page stopped following the props, the `@catch` and a
`reset`. It now does all of these as it does on a client-only mount. The body
still renders again, and the component mounts again, each time its props
change, as before.
