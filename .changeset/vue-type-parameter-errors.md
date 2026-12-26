---
'@tsrx/core': patch
'@tsrx/vue': patch
'@tsrx/typescript-plugin': patch
'@tsrx/content-mapper': patch
---

Report an error in a Vue component's type parameter once, where it is written. In editors, `tsrx-tsc` and TypeScript 7, it was reported two or three times, some of them at a wrong place:

```tsx
export component List<
	T extends Missing,
>(items: T[]) @{ <ul /> }
```

A `// @ts-expect-error` above a type parameter now covers its error on Vue. A `const` type parameter is no longer an error there, and one that nothing uses is reported with `noUnusedParameters`.
