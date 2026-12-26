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

Fix `@ts-expect-error` and `@ts-ignore` in the middle of a statement, in editors, `tsrx-tsc` and TypeScript 7. They had no effect there, and now cover the next line as in a `.tsx` file:

```tsx
const size = (
	// @ts-expect-error
	parse(input) satisfies Size
);

<Item
	// @ts-expect-error
	label={1}
	size={size}
/>
```

A `@ts-expect-error` that had no effect before can now be reported as unused.
