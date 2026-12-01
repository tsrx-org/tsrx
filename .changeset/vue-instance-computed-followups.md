---
'@tsrx/vue-runtime': patch
---

On the Vue target, when the last run's cleanup and the `@switch`'s discriminant
both throw in the same run of a lowered `@switch`, both errors are reported now,
in that order, to the `@catch` around it or the app's error handler; only the
cleanup's was. The warning `instance_computed` gives when Vue lacks its instance
setters is now dropped from production builds, with its message.
