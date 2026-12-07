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
- A watcher created there stops once the page has rendered.
- In a production build, an error thrown by such a watcher as it first runs shows
  the `@catch`, as on the client. It used to be logged, and the server sent the
  body.
