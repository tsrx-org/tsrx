---
'@tsrx/core': patch
---

In the editor and in `tsrx-tsc`, `this` now has the enclosing method's type in an element
or template block of a generator that the compiler moves into a generator of its own
because it has a `yield`. It reported TS2683 there ("'this' implicitly has type 'any'")
and had no type.
