---
'@tsrx/typescript-plugin': patch
---

`tsrx-tsc` accepts a `contentMappers` entry for `@tsrx/content-mapper` that leaves
out `"extensions"`, on TypeScript 7.1.1-rc or a 7.1 nightly from 2026-11-12 on,
which take the extension from the mapper's `package.json`. On an older TypeScript 7
build it stops with a message to add `"extensions": [".tsrx"]` or update
TypeScript, instead of letting `tsc` skip your `.tsrx` files.
