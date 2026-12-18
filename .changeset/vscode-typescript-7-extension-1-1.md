---
'@tsrx/vscode-plugin': patch
---

The TypeScript 7 extension 1.1.0 has TypeScript 7.1.2 built in, which checks `.tsrx`
files, so the TypeScript 7 setup in VS Code needs no setting and no TypeScript in
the project. When an older TypeScript 7 extension runs its built-in 7.0.2, the
extension's notice now says to update the TypeScript 7 extension to 1.1.0 or newer.
