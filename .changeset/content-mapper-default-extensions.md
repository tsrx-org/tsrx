---
'@tsrx/content-mapper': patch
---

The content mapper now declares `.tsrx` as its default extension in its
`package.json`. On TypeScript 7.1.2 or newer, a `contentMappers` entry can be just
`{ "package": "@tsrx/content-mapper" }`, without `"extensions": [".tsrx"]`
(7.1.1-rc and nightlies from 2026-11-12 on also work). Older TypeScript 7 builds
ignore the field and still need `"extensions"`.
