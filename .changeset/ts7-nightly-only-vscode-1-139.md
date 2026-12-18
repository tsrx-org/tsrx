---
'@tsrx/vscode-plugin': patch
---

On VS Code 1.139 and newer, with TypeScript 7 turned on and only the TypeScript 7 Nightly extension installed, the VS Code extension now says that nothing type-checks `.tsrx` files, which is what happens: from 1.139, VS Code's own TypeScript also stands down for the Nightly extension, which only ships a compiler and runs no server. The status item says "No type checking" instead of "VS Code TypeScript", a notice offers to install the TypeScript 7 extension or turn TypeScript 7 off, and the TSRX language server closes tags again. VS Code 1.138 and older keep their own TypeScript on in that setup, and the extension still treats `.tsrx` files there as served by it.
