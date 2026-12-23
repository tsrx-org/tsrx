---
'@tsrx/zed-plugin': patch
'@tsrx/nvim-plugin': patch
---

The tree-sitter grammar parses `component` declarations and the render types `renders`, `renders?` and `renders*` (#1648), and the editor queries highlight them. `component` and `renders` stay names everywhere else.

It also parses a union that starts with `|`, as Prettier prints long ones, and a destructured rest parameter (`...[first, second]: Pair`).

After updating the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.
