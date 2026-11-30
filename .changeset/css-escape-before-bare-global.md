---
'@tsrx/core': patch
---

Keep the combinator after a hex escape that a dropped bare `:global` leaves next to whitespace. `:global.wrap.\31:global .icon` compiled to `.wrap.\31 .icon`: CSS reads the space as the end of the escape, so the rule matched `.wrap.\31.icon`, one compound, instead of `.icon` inside `.wrap.\31`. The same held for a line break, a CR, a CRLF or a form feed there, after a run of bare `:global`s (`:global.\31:global:global .icon`), after a pseudo-class written with an escape in a scoped compound, whose hash goes before the pseudo-class (`.wrap:hove\72:global .icon`), in a compound with a nested rule's `&`, which takes no hash, and where the descendant combinator before a bare `:global` is dropped with it, comments and all (`:global.wrap.\62/* c */ :global .icon`). The `:global` is now written as a space there.
