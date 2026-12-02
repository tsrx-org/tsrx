---
'@tsrx/vue-runtime': patch
---

On the Vue target, a component that is a `@try` body's whole output
(`@try { <Card n={n.value} /> } @catch …`) can now be replaced after hydration.
The boundary couldn't put anything it rendered in its place: when the component
threw on an update, or after a `reset`, the server's nodes stayed, with no error
or warning, and the page stopped following the boundary. It now shows the
`@catch` and renders the body again as it does on a client-only mount.
