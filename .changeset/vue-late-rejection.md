---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

Two fixes for later release candidates of Vue 3.6.

- With Vue 3.6.0-rc.15 and later, an error that a component in the old body of a
  `@try` with `@pending` throws late no longer replaces the new body after a reset, or
  the error that the `@catch` shows (#1421). Examples are a loader that rejects, and an
  async event handler or a watcher of that component. As with earlier versions of Vue,
  such an error is dropped. Vue no longer calls the error hooks of a component that is
  gone, and one of those did this. What the body's own code throws late still shows in
  the `@catch`, as before.
- An `@if` branch or `@switch` case whose statements call `useInstanceInfo`, which
  replaced `useInstanceOption` in Vue 3.6.0-rc.17, or `resolveOwnerComponent` runs them
  in its component, as with Vue's other calls that read the component they run in. The
  compiler goes by the name, so this includes a function of your own with one of these
  names, with any version of Vue: the statements of a branch that calls it run again
  when what they read changes.
