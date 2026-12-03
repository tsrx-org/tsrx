---
'@tsrx/vue': patch
'@tsrx/vue-runtime': patch
---

On the Vue target, a `@try` body that is a fragment (`<><A /><B /></>`) now
hydrates. The server renders the fragment between `<!--[-->` and `<!--]-->`,
and Vapor hydrates that range only for a component marked `__multiRoot`, as
Vue's SFC compiler marks a template with several roots; the boundary wasn't, so
hydrating threw (`Cannot read properties of null (reading 'nodeType')`), or for
a fragment of elements reported a mismatch and rendered them again, and the
body stopped updating. Such a boundary now renders through
`TsrxFragmentErrorBoundary`, a new export of `@tsrx/vue/error-boundary` that is
the same boundary marked `__multiRoot`; when the body throws on the server, it
renders its `@catch` between markers of its own too. So a component whose whole
output is such a `@try` no longer gives its fallthrough attributes (`class`,
`id`, …) to a `@catch` the server renders; the client never gave them to the
`@catch` or the body. A body that is a component whose own output is a fragment
still doesn't hydrate: vue-jsx-vapor doesn't mark that component.
