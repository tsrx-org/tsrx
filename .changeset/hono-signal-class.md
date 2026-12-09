---
'@tsrx/runtime': patch
'@tsrx/hono': patch
---

With Hono 5, a signal from `hono/jsx/signal` now works as the `class` of an
element with scoped styles, also when a spread passes it. Before, the element got
the class `[object Object]` beside its scope class and didn't follow the signal.
