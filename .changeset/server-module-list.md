---
'@tsrx/core': patch
---

`JsxPlatform.serverModule` also accepts a list, so a platform can lower several file-local block kinds for types in one file, such as `module server { … }` beside `module worker { … }`. Each block's colliding imports hoist under names derived from the block name (`__tsrx_<block>_import$<n>`), so two blocks never hoist the same name. The new `JsxServerModule` type describes one entry.
