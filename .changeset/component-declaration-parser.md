---
'@tsrx/core': patch
'@tsrx/prettier-plugin': patch
---

Parse `component` declarations, and the render types `renders`, `renders?` and
`renders*`, in `.tsrx` files (#1648). No target compiles them yet: each reports
`TSRX4007`. The Prettier plugin reports them as an error too, instead of
formatting them.
