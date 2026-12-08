---
'@tsrx/language-server': patch
'@tsrx/typescript-plugin': patch
---

Accept the prereleases of TypeScript 7.1 and 7.2 as the `typescript` peer dependency:
`typescript@next` (now a 7.2 nightly), `typescript@rc` and `typescript@beta`. npm refused
to install them beside these packages (`ERESOLVE`), although they work.
