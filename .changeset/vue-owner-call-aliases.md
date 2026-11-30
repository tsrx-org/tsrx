---
'@tsrx/vue': patch
---

Vue: the check that keeps a branch with setup statements in its component, instead of a `TsrxScope`, when the statements call something that acts on the component (`useSlots`, `useAttrs`, `useModel`, `getCurrentInstance`, `h` and the rest of the list) now follows names through the module's imports and bindings.

- A branch that reaches one of these another way now keeps rendering in its component, as a direct call does: an aliased import (`import { useAttrs as attrs } from 'vue'`), a renamed destructure of Vue's namespace (`const { useSlots: slots } = Vue`), a stored, bound or reassigned function, `useAttrs.call(null)`, `[useAttrs][0]()`, or a function, method, getter or class of the module's own that calls one, followed through the functions it calls. These got the scope before, so on the client they read the scope's empty attributes, slots and props: hydration silently replaced what the server rendered, and `useModel` stopped emitting.
- A branch whose statements call a binding of the module's own that only shares one of these names (a local `h`), a prop (`props.useModel?.()`), a member of a `const` object literal the module never changes (`factory.h()`), or read a binding of its own named `currentInstance`, now renders through `TsrxScope` like any other branch with setup statements, and its statements run once each time it mounts. So does a branch that calls one of these only in a host element's event handler (`<button onClick={() => h('i')}>`), which runs on a DOM event, after the branch has rendered.

A global (an auto-import fills one in), a parameter, a function imported from another module and any other member named like one of these still count by name, since the compiler can't see what they hold. A composable of another module that calls one of these still gets the scope: call it in the component's own setup statements and read the result in the branch.
