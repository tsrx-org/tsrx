---
'@tsrx/eslint-parser': patch
'@tsrx/eslint-plugin': patch
---

Lint files with `component` declarations and `renders` types, which ESLint refused with `This target doesn't compile 'component' declarations yet`:

```tsrx
export component AccountHeader(name: string, 'aria-label' as label?: string) renders Header @{
  <Header title={name} />
}
```

Rules read a component as the function it compiles to, so the rules for functions cover it. Here `no-unused-vars` reports `label`. The errors for component declarations and `renders` types, such as a name in lowercase, are parse errors.

In `@tsrx/eslint-plugin`, `tsrx/require-statement-container-body` reports a component body that needs `@{ ... }`. The suggestion of `tsrx/no-unused-vars` removes the whole parameter, and its `ignoreRestSiblings` option allows an unused one before `...rest`.
