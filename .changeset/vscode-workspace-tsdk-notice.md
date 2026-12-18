---
'@tsrx/vscode-plugin': patch
---

No longer warn at start-up that `.tsrx` files cannot be type-checked when a workspace `tsdk` setting names TypeScript 7.0. The TypeScript 7 extension 1.1.0 runs its built-in 7.1.2 until the user allows that setting. The warning now waits until the TypeScript 7 server reports which compiler it runs.
