---
'@tsrx/vue': patch
---

On the Vue target, the check that keeps an element's `@if` branch of several nodes or text out of `TsrxFragmentScope` when one of its component tags may hold a string (#1596) now goes by the binding the tag reads, not by its name anywhere in the module. A same-named binding in another function, or in an outer scope the component shadows, no longer takes such a branch out of its scope, so it keeps its state and hydrates like any other (`function unrelated() { const Counter = 'unused' }`, or a `let Counter` assigned again elsewhere, beside `<><Counter /><b /></>`). A tag in a parameter's default reads what the function's parameters and the code around the function declare, never what its body declares. What counts as a string is as before: a binding that starts as one or is assigned again.
