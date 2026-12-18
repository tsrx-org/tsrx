---
'@tsrx/content-mapper': patch
---

The content mapper now declares `.tsrx` as its default extension in its
`package.json`. On TypeScript 7.1.1-rc or a 7.1 nightly from 2026-11-12 on, a
`contentMappers` entry can be just `{ "package": "@tsrx/content-mapper" }`, without
`"extensions": [".tsrx"]`. Older TypeScript 7 builds ignore the field and still need
`"extensions"`.
