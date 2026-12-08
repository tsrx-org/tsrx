---
'@tsrx/vue-runtime': patch
---

A `@switch` in an element no longer follows what a cleanup of its last run reads. A
discriminant can register one, such as a composable that counts its users and
lowers the count in `onScopeDispose`. When the `@switch` ran again, that count
became something it follows: it ran again when the count changed later, and a
cleanup that writes the count made it run over and over, until Vue stopped it with
"Maximum recursive updates exceeded".
