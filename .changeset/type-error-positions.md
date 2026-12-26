---
'@tsrx/core': patch
'@tsrx/typescript-plugin': patch
'@tsrx/content-mapper': patch
---

Fix where type errors are reported in editors and by `tsrx-tsc` with TypeScript 5.9. In type parameters or type arguments over several lines, an error could be placed too early, or on another line:

```tsx
export function pick<
	T extends { id: string },
	K extends T['key'], // the error was reported before the type, or on the line above
>(item: T, key: K) {}
```

TypeScript 5.9 can now report errors it missed before. It left out an error on a type that ends in `]`, `}` or `>`, such as `T['key']` outside a list of type parameters.

With TypeScript 7, an error in type arguments over several lines is now on the right line too.
