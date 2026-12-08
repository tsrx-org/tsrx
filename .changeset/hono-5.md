---
'@tsrx/hono': patch
'@tsrx/bun-plugin-hono': patch
---

Support Hono 5. The `hono` peer range is now `^4.13.7 || ^5.0.0`. With Hono 5, the
attributes of a dynamic tag (`<{tag} title={signal}>`) take a signal in the types,
as a static tag's do.
