---
'@tsrx/vue-runtime': patch
---

On the Vue target, an `@if` or `@switch` branch that renders through `TsrxScope` (a branch with setup statements, or a dynamic-tag branch) now resolves a custom directive that its component registered itself, such as `v-paint` with `Object.assign(App, { directives: { paint } })`. Vue resolves a directive against the current instance, which in the branch was the scope: it warned `Failed to resolve directive: paint` and the directive did nothing, on the client and as the branch hydrated. Registered components are unchanged: a string tag (`<{'Local'}>`) in such a branch still renders an element, as the server renders it.
