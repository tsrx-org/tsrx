---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

On the Vue target, `provide()` and `inject()` in the setup statements of an
`@if` branch or a `@switch` case now act the same on the server as on the
client. On the client those statements run as the setup of the branch's own
`TsrxScope`, so what they provide reaches the branch's output only. The server
runs them in the setup of the component that renders the branch, so what they
provided reached that component's other children too (siblings before and after
the branch, other branches) and replaced what the component itself provided for
them, and `inject()` there missed what the component provides. Hydration then
replaced the server's text with the client's. The server now gives what the
statements provide to the branch's output only, and lets them inject what the
component provides, as the client does. In the app's root component, `inject()`
in the statements still reads only what the app provides on the server.
