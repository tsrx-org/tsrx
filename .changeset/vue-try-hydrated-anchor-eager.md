---
'@tsrx/vue-runtime': patch
---

On the Vue target, a hydrated `@try` body that is a component (or another
block without an anchor of its own) is now placed right after the page
hydrates, not at the boundary's first swap. So it still shows the `@catch`, and
renders again, after the nodes the server rendered have moved or changed: a
`VaporKeepAlive` that put the boundary's host away and brought it back, or a
VDOM component whose own child changed its root element. A page hydrated into a
container that isn't in the document swaps there too.
