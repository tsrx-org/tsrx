---
'@tsrx/vue': patch
---

On the Vue target, a same-named string elsewhere in the module no longer takes an element's `@if` branch of several nodes or text out of `TsrxFragmentScope` when the branch's component tag is known to hold a component. #1596 keeps such a branch out of the scope when a tag may hold a string, by name across the whole module, so `function unrelated() { const Counter = 'unused' }`, or a `let Counter` assigned again in another function, also unscoped `<><Counter /><b /></>` beside `function Counter()`. That branch then rendered again on every change and didn't hydrate from server-on markup. Now, when every binding of the tag's name declared in a scope around it is never written and holds a function, a class, a function or class expression, Vue's component factory, or another such name, the branch keeps its scope. Otherwise, including for a parameter, an import, a TypeScript namespace member, or a branch that renders `<option>` elements, the check is main's.
