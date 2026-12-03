---
'@tsrx/vue': minor
---

On the Vue target, an element's `@if` branch that renders several nodes (`<><Counter /><b /></>`), static text (`<>offline</>`), or either of them after setup statements, now renders through `TsrxFragmentScope` when the element has no element child and has an expression child such as `{user.name}`. In such an element, vue-jsx-vapor renders the `@if` and the expression child, with any text or other `@if`s between them, in one `setNodes` call, which evaluates the `@if` as a plain value.

When every branch of the `@if` renders that way or is one element, the `@if` renders as `v-if` / `v-else-if` / `v-else` elements. The branch then stays mounted while its condition holds, where it used to render again, components and all, whenever anything its condition read changed, even while the condition held (#1402). Server-rendered markup now hydrates from each server state and follows, where it used to report `No current hydration node was found` and stop updating. A fragment nested in the branch's fragment (`<><><Counter /><i /></><u /></>`) still reports `Hydration node mismatch` and replaces the server's nodes before it follows. The server markup is the same, except that a branch with setup statements, and a later branch of an `@else if` chain, lose one pair of fragment markers. A dynamic tag branch (`<{tag}>`) with setup statements, right beside an expression child, now scopes too.

Migration: in a host element with no element child and an expression child that isn't a choice, two kinds of branch with setup statements, which kept the shared lowering until now, run their statements once each time the branch mounts, as #1547 made them do for a branch whose output is one element: a branch whose output after the statements is a fragment of elements and text, and a dynamic tag branch right beside the expression child. So a value the statements compute keeps the value it had when the branch mounted, where it used to follow what it read. In

```tsrx
<div>
  @if (user.online) {
    const label = 'L:' + user.name;
    <><b>{label}</b><Counter /></>
  }
  {user.name}
</div>
```

renaming the user no longer changes `L:Ann` while the branch stays. To follow it, compute it where it's read (`<b>{'L:' + user.name}</b>`) or in a `computed` (`const label = computed(() => 'L:' + user.name);`, then `label.value`). Lifecycle hooks and watchers in those statements now belong to the branch: `onMounted` runs each time it mounts, and `onUnmounted` runs and a `watch` stops when it goes away. The component's own `onBeforeUpdate` and `onUpdated` no longer run for updates inside any branch this change scopes, with or without statements, as for a `TsrxScope` branch; watch the values the branch reads instead. An error thrown in such a branch, in an event handler or an effect there, reaches the `onErrorCaptured` hooks around the component and `app.config.errorHandler` with the scope as the instance it comes from, not the component.

Not fixed:

- A branch with an expression child of its own at the top (`<>{user.name}</>`, `<><b /> {count}</>`) keeps the previous lowering, and so does the rest of its `@if`: vue-jsx-vapor renders such a child with `createNodes`, which doesn't take the server's nodes.
- An element that would keep another choice beside the converted `@if` (an authored ternary, also behind a type assertion, a dynamic tag `@if` that isn't beside the expression child, an `@if` that a guard below keeps) keeps the previous lowering whole. Such a choice would become a `createIf` whose empty branch throws `insertBefore` on server-off markup and stops the rest of the component hydrating.
- Hydration still keeps only the last of the text and expression children beside the converted `@if`. Static text before it is dropped (`Welcome back, {user.name}` hydrates as `Ann`), so is every expression child but the last (`{name}{'/' + name}` hydrates as `/Ann`), and one beside a false `&&` can show twice. That is vue-jsx-vapor's `setNodes`, which does the same on main with no `@if` (`<div>Welcome back, {user.name}</div>`) and in any element with an element child. Before, such an element kept the server's text but stopped updating.
- A dynamic tag branch still scopes only right beside an expression child, as before.
- Inside a `@try` body, an element of the branch holding a ternary with text branches (`<b>{ok ? 'yes' : 'no'}</b>`) shows the `@catch` content inside that element after hydration, with a `Hydration node mismatch` warning, where it used to show the right text but stop updating. vue-jsx-vapor does the same for such an element with no `@if`.

These keep the previous lowering, since in a scope they would resolve against the scope instead of the component rendering them: a branch holding a `<slot>`, a `ref` that may be a string, a callback `ref` that may read the refs object (a second or rest parameter, `arguments`), a custom directive, a component tag that may hold a string (a literal, a template, a concatenation, `String()`, a choice, another name for one, or a binding assigned again, matched by name anywhere in the module), or a call to `inject` or `provide` (also imported under another name, or as `Vue.inject`); and every such branch in a module that names `onErrorCaptured` or `errorCaptured`, whose hook would see the branch's errors as a child's. A branch holding a `<component is>` keeps the previous lowering too, so it still renders again on each change; vue-jsx-vapor currently renders that tag as a plain `<component>` element either way. So do a branch outside a host element, and one in an element with an element child (an element, a `@try`, an `@if` that already renders as `v-if` elements) or with no expression child other than choices, where the `@if` is a `createIf` of its own. Not caught, as in a `TsrxScope` branch: a `const` alias of `inject`, a function of your own that calls it, an `onErrorCaptured` re-exported under another name, a component tag that is a destructured or member value holding a string, or a plain parameter holding one, a binding assigned a string through `Tag! = …` or `for (Tag of …)`, and a function of the module named `ref`.
