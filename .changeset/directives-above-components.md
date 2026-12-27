---
'@tsrx/core': patch
'@tsrx/vue': patch
'@tsrx/typescript-plugin': patch
'@tsrx/content-mapper': patch
---

Apply a `// @ts-expect-error` above a Vue component to the whole line, as on the other targets. In a component with props, it only covered the props' types. An error in a type parameter, a default value or the body was still reported, and the comment was reported as unused:

```tsx
// @ts-expect-error
export component List<T extends Missing>(items: T[]) @{ <ul /> }
```

One above a prop now also covers the prop's default value and its pattern on Vue, not only its type.

On the other targets, a comment above a component no longer hides errors in props that are on later lines:

```tsx
// @ts-expect-error
export component List<T extends Missing>(
	items: T[],
	label: Mising, // now reported
) @{ <ul /> }
```

Renaming a type parameter from a prop's type now renames all of its uses on Vue.
