---
'@tsrx/zed-plugin': patch
'@tsrx/nvim-plugin': patch
---

The tree-sitter grammar parses much more TypeScript, which used to leave error nodes that broke highlighting and folding around it:

- optional calls (`f?.(x)`), sequences, `import.meta`, `f<T>` without a call, and assignments to elements (`[a[0], a[1]] = pair`);
- conditional types with `infer`, mapped types, type predicates (`x is T`, `asserts x`), call signatures, labeled, optional and rest tuple members, `import('x')` types, and `const`, `in` and `out` type parameters;
- `namespace`, `enum`, everything after `declare`, functions and methods without a body, `private` and other member modifiers, and `import x = require('x')`;
- element names with hyphens or type arguments, and attribute strings that span lines.

A `component` declaration right after a function or a class now parses too.

Names of functions, classes, methods, calls and properties are highlighted as such. Before, the pattern for variables came later and won.

After updating the Neovim plugin, rebuild the parser with `:TSInstall! tsrx`.
