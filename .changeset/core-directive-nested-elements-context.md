---
'@tsrx/core': patch
---

A directive (`@if`, `@for`, `@switch`, `@try`) two or more elements deep in markup in an attribute value, a spread attribute, or a `( )` or `${ }` in code no longer breaks what follows those elements. `<Foo p={c ? <a><b>@for (const x of xs; key x) {<i />}</b></a> : null} />` threw `Unexpected token` at `null` (``Unexpected token `}`. Did you mean `&rbrace;` or `{"}"}`?`` with three elements), deeper markup failed the same way in the `:` branch and in `p={…}` itself (`Unterminated regular expression`), and `(<a><b>@if (c) {}</b></a>, 1) / 2` read `/ 2` as a regular expression. After its blocks, the directive put back the template context of one element around it inside a `{ }` container, and of none outside one, so each later closing tag popped one context too many. It now restores the tokenizer's context stack as it was at its `@`, and the element parses the same in a conditional's `?` branch as in its `:` branch, at any depth.
