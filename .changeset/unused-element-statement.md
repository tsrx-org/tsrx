---
'@tsrx/core': patch
---

In the editor and in `tsrx-tsc`, a template element whose output isn't used no longer
gets a TypeScript syntax error beside its own error (TS2657 after another such
element, or TS1005 before an `else`). At module level, where such an element compiles
without an error, two in a row or one before an `else` no longer give output that the
next tool can't parse.
