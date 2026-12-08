---
'@tsrx/core': patch
---

On TypeScript 7, the editor now offers an import that needs a new import line (such as
`useMemo` from `react`) in a component with static output or a `<style>` block, and in a
file that starts with `'use client';`. It left the name out of the completion list. A file
without imports where the compiler adds one of its own, for `@for` for example, still
waits for microsoft/TypeScript#64119.

Static output after a `throw` or `return` is now reported as unreachable, as other output
already was.
