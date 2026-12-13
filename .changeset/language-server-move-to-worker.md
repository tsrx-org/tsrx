---
'@tsrx/language-server': patch
---

Offer Octane's "Move to module worker" refactor in `.tsrx` files. At the cursor, the language server asks the project's `octane/compiler` (when it has `moveToWorker`) and offers the move as a refactor that applies as one edit. When a worker would not help, or the move would change the code's behavior, the action shows disabled with the compiler's explanation. It is never a quick fix and is not part of fix-all. Projects on an older Octane see nothing.
