---
'@tsrx/core': patch
'@tsrx/react': patch
'@tsrx/preact': patch
'@tsrx/hono': patch
'@tsrx/solid': patch
'@tsrx/vue': patch
---

Compile `component` declarations to function components (#1648). Each parameter is a prop:

```tsx
component Field(label: string, size: number = 20, 'aria-label' as name?: string) {
	return <input title={label} aria-label={name} {size} />;
}
```

On Solid and Vue, defaults, renamed props, patterns and `...rest` stay live.

The render types `renders`, `renders?` and `renders*` aren't checked yet, so each still reports `TSRX4007`.
