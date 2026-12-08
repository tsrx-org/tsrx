---
'@tsrx/core': patch
---

In the editor and in `tsrx-tsc`, the `class` of an element with scoped styles is now
checked as in any other element. Before, it was always a string there. So a
component that takes another `class` got a false error through a dynamic tag
(`<{Part} class={{ red: true }} />`), and a wrong `class` wasn't reported. Code such
as `className={on && 'red'}` can get a new error in an element with scoped styles,
as it already did in any other: write `on ? 'red' : undefined`.
