---
'@tsrx/vue-runtime': patch
'@tsrx/vue': patch
---

A `provide()` in a `@try` body or a `@catch` now works on the server, as it does
on the client: it reaches what the `@try` renders, and not its siblings. This
includes a `provide()` in the statements of a branch inside a `@try`. The server
ran that code outside any setup, so Vue warned that `provide()` can only be used
inside `setup()` and did nothing, and the page showed another value until it
hydrated.

That code now runs as the setup of the `@try` on the server too, with these
effects:

- `onMounted()` and the other lifecycle hooks no longer warn there. They still
  don't run on the server. `onServerPrefetch()` still isn't run and still warns.
- `onErrorCaptured()` there gets the errors of the components the `@try` renders.
- What a watcher there throws after the body has run, such as an async one that
  rejects, or what one in a `@catch` throws, goes to the `onErrorCaptured()` hooks
  around it and to `app.config.errorHandler`. Vue handled it as an error of no
  component.
