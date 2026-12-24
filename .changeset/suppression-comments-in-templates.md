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

Fix `@ts-expect-error` and `@ts-ignore` in templates, in editors, `tsrx-tsc` and TypeScript 7. Each now covers the next line and no other:

```tsx
<List>
	{/* @ts-expect-error */}
	<Item label={1} />
	<Item label={2} /> {/* no longer hidden by the comment above */}
	@if (open) {
		// @ts-expect-error -- no longer ignored in a block
		<Item label={3} />
	}
</List>
```
