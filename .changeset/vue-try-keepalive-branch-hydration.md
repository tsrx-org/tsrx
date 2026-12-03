---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` that is an `@if` branch now hydrates, directly
(`@if (open) { @try {…} @catch … }`) or as the whole output of the branch's
component, also inside a `VaporKeepAlive` or `VaporTransition`. The boundary
gives its hydrated body a fragment whose anchor it places as it mounts; until
then that anchor was out of the document, and Vue, which reads a fragment's
anchor as the end of its block, threw (`Cannot read properties of null (reading
'insertBefore')`) hydrating the `@if` around the branch, and the branch never
switched afterwards. The fragment now has no anchor until the boundary places
it, so Vue finds the end of the branch from the server's nodes.
