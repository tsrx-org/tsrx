---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, `TsrxScope`, `TsrxFragmentScope` and `scope_content` now live in a module of their own, `@tsrx/vue-runtime/scope` (re-exported as `@tsrx/vue/scope`), and compiled output imports them from there. In the boundary runtime, which reads Vue's whole namespace, they pulled that runtime and all of Vue into every app with an `@if` or `@switch` branch that has setup statements, or an `@if` branch that is a dynamic tag beside an expression child. Such an app with no `@try` now builds about 52 KB gzip smaller (a minimal one goes from 103.6 KB to 52 KB). An app with a `@try` and no such branch now leaves the scopes out.

`@tsrx/vue/error-boundary` and `@tsrx/vue-runtime/error-boundary` still export all three. With `runtimeImports: 'direct'`, compiled output now needs a `@tsrx/vue-runtime` that has the `scope` subpath, this release or later, so a library that compiles in that mode should raise its `@tsrx/vue-runtime` lower bound to this release.
