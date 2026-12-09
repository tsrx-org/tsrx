---
'@tsrx/runtime': patch
'@tsrx/hono': patch
---

On the server with Hono 5, a `class` promise that settles to JSX is now escaped in an
element with scoped styles, as Hono 5 does in any other element. Before, the JSX's
markup was printed into the attribute as it was, so a quote in it ended the
attribute.
