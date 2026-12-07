---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

Two fixes for later release candidates of Vue 3.6.

- With Vue 3.6.0-rc.15 and later, a loader that rejects after a `@try` with
  `@pending` was reset no longer replaces the new body with the `@catch` (#1421). Vue
  no longer calls the error hooks of a component that is gone, and one of those kept
  such an error away from the new body.
- An `@if` branch or `@switch` case whose statements call `useInstanceInfo`, which
  replaced `useInstanceOption` in Vue 3.6.0-rc.17, or `resolveOwnerComponent` runs them
  in its component, as with Vue's other calls that read the component they run in. The
  compiler goes by the name, so a function of your own with one of these names counts
  too, with any version of Vue.
