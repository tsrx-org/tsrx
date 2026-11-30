---
'@tsrx/core': minor
---

A directive (`@if`, `@for`, `@switch`, `@try`) two or more elements deep in markup in an attribute value, a spread attribute, or a `( )` or `${ }` in code no longer breaks what follows those elements. `<Foo p={c ? <a><b>@for (const x of xs; key x) {<i />}</b></a> : null} />` threw `Unexpected token` at `null` (``Unexpected token `}`. Did you mean `&rbrace;` or `{"}"}`?`` with three elements), deeper markup failed the same way in the `:` branch and in `p={…}` itself (`Unterminated regular expression`), and `(<a><b>@if (c) {}</b></a>, 1) / 2` read `/ 2` as a regular expression. After its blocks, the directive put back the template context of one element around it inside a `{ }` container, and of none outside one, so each later closing tag popped one context too many. It now restores the tokenizer's context stack as it was at its `@`, and the element parses the same in a conditional's `?` branch as in its `:` branch, at any depth.

Around it:

- A `@{ }` child right after a directive is read like any other child. Reading its `@` after the directive's block pushed a statement context that the code block kept, so `(<a>@if (k) {}@{ <i /> }{c && <i />}</a>) / 2`, the same markup in a template literal or a directive's header, and in a container `<Foo p={<a>@if (k) {}@{} 1st</a>} />` or `@{}#1`, threw.
- In a collecting or loose parse (the editor's), a clause that belongs to no directive right after another directive's block (`@for (…) {…}@else {…}`, TSRX1012), in markup in an attribute value or in code, now collects TSRX1012 where it threw `Unexpected token`, and `<Foo p={<a><a>@if (<b />) {}</a></a>} q={1} />`, an element in the header of a directive in the first element of a container, no longer fails with TSRX1008.
- In an element inside a `{ }` container, a `/>` after other text is text, as outside one: `<Foo p={<a>x /> y</a>} />` and `<Foo p={<a>< b /></a>} />` threw `Invalid regular expression flag`, and `<Foo p={<a>x/><b /></a>} />` dropped the `x`. A `/>` that starts a run of text (`<a>/></a>`) still fails, in and out of containers.

A `<` that can't start a tag right after a directive's block outside a `{ }` container, or right after a `@{ }` block with statements that follows a directive inside one, is now text, as after any other child. `<a>@if (c) {<i />}< b /></a>` and `<Foo p={<a>@if (c) {}@{ foo(); }< b /></a>} />` gave the element `<b />` and now give the text `< b />`, so `< b></b>` there now fails (TSRX1002, or TSRX1003 in a collecting parse), and `<3` or `<= x` after a directive, which threw, are text.

Migration: to keep an element right after a directive or a code block, write its tag with no whitespace after the `<` (`<b />` rather than `< b />`), as Prettier formats it.
