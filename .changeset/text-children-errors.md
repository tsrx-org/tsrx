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

Report the error for text a component doesn't take as a child (TS2747) on the text. TypeScript 7 put it on an unrelated line when the text came after another child, and `tsrx-tsc` and editors with TypeScript 5.9 put it at the end of an arrow function's body:

```tsx
component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }

<Menu><MenuItem />text</Menu>;
items.map(() => <Menu>text</Menu>);
```
