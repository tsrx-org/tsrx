---
'@tsrx/core': patch
'@tsrx/prettier-plugin': patch
'@tsrx/vscode-plugin': patch
---

`.tsrx` modules can mark a function, method, or function type `impure`,
`suspends`, or `owned` (#1639): `export impure function track() {}`,
`const load = suspends async (id: string) => …`,
`export owned function useMenu() {}`,
`type Save = impure (item: Item) => void`. The parser sets `impure`, `suspends`,
and `owned` flags on every function node and starts a marked one at its first
modifier. A modifier with no function after it on its line, a repeated one, or
one out of order (`impure`, `suspends`, `owned`, then `async`, `get`, or `set`)
is TSRX4004. So is `owned` with `impure` or `async`, or on a setter. The words
stay identifiers everywhere else, and in `.ts` and `.js` files.

The Prettier plugin keeps the modifiers when it formats, and the TextMate
grammar highlights them as `storage.modifier.impure`,
`storage.modifier.suspends`, and `storage.modifier.owned`. Compiled output
leaves them out.
