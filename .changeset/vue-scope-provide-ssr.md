---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

On the Vue target, what the setup statements of an `@if` branch or a `@switch`
case provide with `provide()` now reaches only the branch's output on the
server too, as on the client. On the client those statements run as the setup
of the branch's own `TsrxScope`. The server runs them in the setup of the
component that renders the branch, so what they provided reached that
component's other children too (siblings before and after the branch, other
branches) and replaced what the component itself provided for them; hydration
then replaced the server's text with the client's.
