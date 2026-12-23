---
'@tsrx/core': patch
'@tsrx/react': patch
'@tsrx/preact': patch
'@tsrx/hono': patch
'@tsrx/solid': patch
'@tsrx/vue': patch
'@tsrx/typescript-plugin': patch
'@tsrx/content-mapper': patch
---

Type check `component` declarations and the render types `renders`, `renders?` and `renders*` (#1648), in editors, `tsrx-tsc` and TypeScript 7:

```tsx
component MenuItem(label: string) @{ <li>{label}</li> }
component DangerItem() renders MenuItem @{ <MenuItem label="Delete" /> }

component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }

<Menu>
	<DangerItem />
	{/* error: a <p> isn't a MenuItem */}
	<p />
</Menu>
```

A component also can't be called, declared inside another component or a hook, use `this`, or assign to its props, and every path through it has to return. A `ref` prop needs React 19 or Preact 11.
