---
'@tsrx/core': patch
'@tsrx/prettier-plugin': patch
'@tsrx/vscode-plugin': patch
---

`.tsrx` modules can mark a function, method, or function type `impure` or
`suspends` (#1639): `export impure function track() {}`,
`const load = suspends async (id: string) => …`,
`type Save = impure (item: Item) => void`. The parser sets `impure` and
`suspends` flags on every function node and starts a marked one at its first
modifier. A modifier with no function after it on its line, a repeated one, or
one after `suspends`, `async`, `get`, or `set` is TSRX4004. Both words stay
identifiers everywhere else, and in `.ts` and `.js` files.

The Prettier plugin keeps the modifiers when it formats, and the TextMate
grammar highlights them as `storage.modifier.impure` and
`storage.modifier.suspends`. Compiled output leaves them out.
