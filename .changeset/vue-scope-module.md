---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, `TsrxScope`, `TsrxFragmentScope` and `scope_content` now live in a module of their own, `@tsrx/vue-runtime/scope` (re-exported as `@tsrx/vue/scope`), and compiled output imports them from there. In the boundary runtime, which reads Vue's whole namespace, they pulled that runtime and all of Vue into every app with an `@if` or `@switch` branch that has setup statements or is a dynamic tag: about 52 KB gzip. A production build of such an app with no `@try` goes from about 103.6 KB to 52 KB gzip. An app with a `@try` and no such branch now leaves the scopes out.

`@tsrx/vue/error-boundary` and `@tsrx/vue-runtime/error-boundary` still export all three. With `runtimeImports: 'direct'`, compiled output now needs a `@tsrx/vue-runtime` that has the `scope` subpath, this release or later.
