---
'@tsrx/vue': patch
---

Vue: the check that keeps a branch with setup statements in its component, instead of a `TsrxScope`, now follows the module's imports and bindings. Before, it matched names only. A branch that called `useSlots`, `useAttrs`, `useModel`, `getCurrentInstance`, `h` or another function on its list under another name got the scope and read the scope's empty attributes, slots and props, so hydration silently replaced what the server rendered and `useModel` stopped emitting. Such a branch now keeps rendering in its component when its statements read:

- an owner function imported from Vue under another name (`import { useAttrs as attrs } from 'vue'`) or taken out of Vue's namespace (`const { useSlots: slots } = Vue`, `Vue[key]()`);
- anything given one or holding one, through a declaration, an assignment, a write to a member or a storing method (`push`, `set` and the like): a stored, bound or reassigned function, `useAttrs.call(null)`, `[useAttrs][0]()`, or an object, array, `computed` or class that holds or calls one;
- a function or class of the module's own that calls one, followed through the functions it calls, or what such a function returned.

What an owner call returns in the component's own setup (`const attrs = useAttrs()`) belongs to the component, so a branch that only reads it still renders through `TsrxScope`; what `resolveDirective()` returns doesn't, since the directive can be the module's own code, run where the branch applies it. A binding that holds owner code counts wherever the branch reads it, even only as a value, such as a handler. Anything named like an owner function still counts by name, as before, even a binding of the module's own (`const h = (n) => n * 2`), a prop (`props.useModel()`) or a member (`factory.h()`), and so does anything named `currentInstance` except in a type annotation. The by-name rule now also reaches a value worked out in setup with one of these: a branch that reads what a local `h(2)`, `factory.h()` or `props.useModel?.()` returned, or a value worked out from a local `currentInstance`, keeps rendering in its component where it got the scope before. A branch the check keeps hydrates as it did before 0.5.0, which fails beside an expression in the same element.

What the check can't follow still gets the scope, as before:

- a composable imported from another module that calls an owner function: call it in the component's own setup statements and read the result in the branch (the result of a composable of the module's own still counts, since it can hold owner code);
- a value a parent passes in (a prop, or an attribute or slot read through `useAttrs()` or `useSlots()`), and a helper's parameter given an owner function by its caller;
- an owner function stored by a call other than a storing method (`register(api, useAttrs)`, `Object.assign(api, { read: useAttrs })`, `Object.defineProperty`), through an alias or another object that holds the one the branch reads, or into what a method or an assignment returned (`list.at(0).read = useAttrs`, `(api.list ??= []).push(useAttrs)`);
- Vue's namespace handed on whole (`use(Vue)`, `{ Vue }`), given to another binding, or loaded with `import('vue')`;
- a getter on a built-in prototype, TypeScript namespaces and `import read = Vue.useAttrs`.
