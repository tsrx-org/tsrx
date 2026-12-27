---
'@tsrx/core': minor
'@tsrx/solid': minor
---

Compile the parameters of a `component` on Solid to plain destructured props. The compiler no longer rewrites reads of `title` to `props.title`, or adds memos and `omit` for defaults, patterns and `...rest`:

```tsx
component Card(title: string) @{ <h2>{title}</h2> }
// function Card({ title }: { title: string }) { return <h2>{title}</h2>; }
```

As in a function, a destructured prop keeps the value it had at setup. For props that change, take the props object and read its members:

```tsx
component Card(...props: { title: string }) @{ <h2>{props.title}</h2> }
```

`@tsrx/core`'s `LivePropsPlatform` no longer has `omit` or `dynamic`, and `pattern` is required.
