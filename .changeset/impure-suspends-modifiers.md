---
'@tsrx/content-mapper': patch
'@tsrx/core': patch
'@tsrx/prettier-plugin': patch
'@tsrx/typescript-plugin': patch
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

`renders C` is a type for what a component renders: an element of `C`, or of a
component declared to render it. `header: renders Header` says what a prop must
hold, and `function AccountHeader(): renders Header @{ … }` says what a component
renders. TypeScript checks both across modules, from source or from emitted
declarations, where each component now has a private `__tsrx_brand` property. A
path that can't render one component element is TSRX4005. Nothing changes at
runtime.
