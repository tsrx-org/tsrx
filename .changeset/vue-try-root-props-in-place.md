---
'@tsrx/vue-runtime': minor
---

On the Vue target, a component that is a `@try` body's whole output now updates
its props in place, as it does anywhere else. The boundary read that
component's props as it rendered, so any change of a prop rendered the body
again: the component mounted again, its setup ran again and its state (its
`ref`s, its children's state) started over. Now the
component keeps its state, on a client-only mount and after hydration, as a
component inside an element in the body already did. An error it throws as it
renders, or from a prop's expression, still shows the `@catch`.

Migration: a component whose setup throws because of a prop's value no longer
reaches the `@catch` when that prop changes later, because its setup doesn't run
again; it still does when the value is already there as it first renders. Throw
where the prop is read as the component renders, or in a `computed` it renders,
instead:

```tsrx
// Before: only the first value of `failed` could reach the @catch.
function Card(props: { failed: boolean }) @{
	if (props.failed) throw new Error('failed');
	<p>{'ok'}</p>
}

// After: each change of `failed` is read as the component renders.
function fail(): string {
	throw new Error('failed');
}
function Card(props: { failed: boolean }) @{
	<p>{props.failed ? fail() : 'ok'}</p>
}
```
