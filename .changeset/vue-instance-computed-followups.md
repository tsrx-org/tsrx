---
'@tsrx/vue-runtime': patch
---

On the Vue target, when the last run's cleanup and the discriminant of a lowered
`@switch` both throw in the same run, the discriminant's error is no longer
lost. The app's error handler gets both, the cleanup's first; a `@catch` around
a `@try` body shows the `switch`'s, the later one, where it showed the
cleanup's. The warning `instance_computed` gives when Vue lacks its instance
setters is now dropped, with its message, from production builds that define
`process.env.NODE_ENV`.
