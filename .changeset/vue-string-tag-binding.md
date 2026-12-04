---
'@tsrx/vue': patch
---

On the Vue target, the check that keeps an element's `@if` branch of several nodes or text out of `TsrxFragmentScope` when one of its component tags may hold a string (#1596) now counts only bindings of the tag's name that the tag may read: those declared in a scope around it. A same-named string, or a same-named binding assigned again, in another function or block no longer takes such a branch out of its scope, so it keeps its state and hydrates like any other (`function unrelated() { const Counter = 'unused' }` beside `<><Counter /><b /></>`). The same holds for a name a string's initializer reads. What counts as a string is as before: a binding that starts as one or is assigned again, in any scope around the tag, including one the component shadows.
