---
'@tsrx/vue': patch
---

On the Vue target, the check that keeps an element's `@if` branch of several nodes or text out of `TsrxFragmentScope` when one of its component tags may hold a string (#1596) now goes by the binding the tag reads, not by its name anywhere in the module. A same-named binding in another function, or in an outer scope the component shadows, no longer takes such a branch out of its scope, so it keeps its state and hydrates like any other (`function unrelated() { const Counter = 'unused' }` beside `<><Counter /><b /></>`). And a write the check missed now counts: `Tag! = …`, `(Tag as T) = …`, `for (Tag of …)` and `for (Tag in …)`. A tag that may hold a string resolves by name against the component rendering it, which a scope would replace, so such a branch keeps the previous lowering, as one after `Tag = …` already did.
