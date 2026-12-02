---
'@tsrx/vue-runtime': minor
'@tsrx/vue': minor
---

On the Vue target, a component that is a `@try` or `@catch` body's whole output
now updates its props in place, as it does anywhere else. The boundary read that
component's props as it rendered, so any change of a prop rendered the body
again: the component mounted again, its setup ran again and its state (its
`ref`s, its children's state) started over. Now a prop change alone keeps the
component and its state, on a client-only mount and after hydration, as a
component inside an element in the body already did. A body whose own
statements read the changing value still renders again as a whole. An error a
`@try` body's component throws as it renders still shows the `@catch`. A prop's
expression that throws is now handled as a throw from the body's other
expressions is.

Migration: the component's setup no longer runs again when only a prop changes,
in a `@try` body or a `@catch` body. So a value its setup works out from a prop
(`const label = props.name + '!'`) keeps the value it had when the component
mounted, as it would anywhere else: read the prop where the component renders,
or in a `computed`. And a component whose setup throws because of a prop's value
no longer reaches the `@catch` when that prop changes later; it still does when
the value is already there as it first renders. Throw where the prop is read as
the component renders, or in a `computed` it renders, instead:

```tsrx
// Before: the setup throws. It reached the @catch on a later change only
// because the component mounted again; now its setup runs once.
function Card(props: { failed: boolean }) @{
	if (props.failed) throw new Error('failed');
	<p>{'ok'}</p>
}

// After: `okOrThrow` runs each time the component renders `failed`.
function okOrThrow(failed: boolean): string {
	if (failed) throw new Error('failed');
	return 'ok';
}
function Card(props: { failed: boolean }) @{
	<p>{okOrThrow(props.failed)}</p>
}
```
