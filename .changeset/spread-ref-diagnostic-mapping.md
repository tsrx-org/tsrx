---
'@tsrx/core': patch
'@tsrx/react': patch
'@tsrx/preact': patch
'@tsrx/solid': patch
'@tsrx/vue': patch
'@tsrx/hono': patch
---

An element that spreads props and also sets its own `ref` (`<button {...attrs()} ref={local} />`) now shows a type error on the spread's `ref` at the spread in the editor. Before, TypeScript reported it on code the compiler generates, with no place in your file to show it, so the error never appeared. The compiled output is unchanged ([#1636](https://github.com/tsrx-org/tsrx/issues/1636)).
