---
'@tsrx/vue': patch
---

On the Vue target, a host element's child `@switch` in a `@try` body beside
`@pending` without `@catch` now renders as `v-if` / `v-else-if` elements with a
`computed` that picks the case, as it already did in a `@try` body with
`@catch`. That body is `Suspense`'s default slot, which kept the shared
lowering, so the case rendered again, components and all, whenever what the
`switch` read changed, even when it picked the same case. Now the case stays
mounted while it stays picked. As for the other lowered `@switch`es, the
element's attribute expressions now run before the `switch` on the client.
A body that is only an `@if` or a `@switch` is unchanged.
