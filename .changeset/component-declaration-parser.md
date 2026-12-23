---
'@tsrx/core': patch
'@tsrx/prettier-plugin': patch
---

Parse and format `component` declarations, and the render types `renders`,
`renders?` and `renders*`, in `.tsrx` files (#1648). No target compiles them yet:
each reports `TSRX4007`.
