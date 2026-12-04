---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

On the Vue target, a `@try` body that throws as it hydrates no longer leaves
part of itself on the page. When a component in the body, or an `@if` branch
with setup statements, threw while the page hydrated, the boundary dropped the
body and rendered its `@catch`, but the body's nodes were already in the
document: the server's, or the ones Vue made in their place when the server had
rendered the `@catch`. They stayed in front of the `@catch` for the life of the
page, also after `reset()`, and the `@catch` hydrated the nodes after them,
which took a sibling of the `@try` off the page. The boundary now keeps the
hydrated body until it has mounted, then renders the `@catch` in its place. The
`@catch` appears in the microtasks right after the page mounts, before anything
is painted, so an ancestor's or a later sibling's `onMounted`, and code that
runs right after `app.mount()`, still see the body, not the `@catch`. When an
outer `@try`'s body throws in the same hydration, the inner `@catch` still
renders first, and the outer `@catch` shows the error that came first, as on a
client-only mount. Inside a `Suspense` that is still pending as the page
hydrates, for a body whose own expressions throw as it renders, and for a
component in an `@if` branch the server rendered, which Vue's `createIf` can't
hydrate, it works as before.
