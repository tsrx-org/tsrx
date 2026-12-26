#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const package_dir = path.resolve(__dirname, '..');
const repo_root = path.resolve(package_dir, '../..');
const specification_path = path.join(repo_root, 'website-tsrx/src/pages/specification.tsrx');
const features_path = path.join(repo_root, 'website-tsrx/src/pages/features.tsrx');
const getting_started_path = path.join(repo_root, 'website-tsrx/src/pages/getting-started.tsrx');

export const generated_docs_path = path.join(package_dir, 'src/generated/docs.js');

/**
 * @param {string} name
 * @param {string} specification_source
 */
function extract_string_array_constant(name, specification_source) {
	const start_marker = `const ${name} = [`;
	const start = specification_source.indexOf(start_marker);
	if (start === -1) {
		throw new Error(`Could not find ${name} in ${path.relative(repo_root, specification_path)}`);
	}
	const body_start = start + start_marker.length;
	const end = specification_source.indexOf("].join('\\n');", body_start);
	if (end === -1) {
		throw new Error(
			`Could not find end of ${name} in ${path.relative(repo_root, specification_path)}`,
		);
	}
	const body = specification_source.slice(body_start, end);
	const values = [];
	const literal_pattern = /'((?:\\'|[^'])*)'/g;
	let literal_match;
	while ((literal_match = literal_pattern.exec(body))) {
		values.push(literal_match[1].replaceAll("\\'", "'"));
	}
	return values.join('\n');
}

export async function generate_docs_index() {
	const specification_source = fs.readFileSync(specification_path, 'utf8');
	fs.accessSync(features_path);
	fs.accessSync(getting_started_path);

	const expression_value_grammar = extract_string_array_constant(
		'EXPRESSION_VALUE_GRAMMAR',
		specification_source,
	);
	const template_expression_grammar = extract_string_array_constant(
		'TEMPLATE_EXPRESSION_GRAMMAR',
		specification_source,
	);
	const style_grammar = extract_string_array_constant('STYLE_GRAMMAR', specification_source);
	const script_grammar = extract_string_array_constant('SCRIPT_GRAMMAR', specification_source);
	const style_scope_example = extract_string_array_constant(
		'STYLE_SCOPE_EXAMPLE',
		specification_source,
	);
	const style_theme_example = extract_string_array_constant(
		'STYLE_THEME_EXAMPLE',
		specification_source,
	);
	const style_static_constraints = extract_string_array_constant(
		'STYLE_STATIC_CONSTRAINTS',
		specification_source,
	);
	const server_extension_grammar = extract_string_array_constant(
		'SERVER_EXTENSION_GRAMMAR',
		specification_source,
	);

	const docs = [
		{
			slug: 'overview',
			title: 'TSRX Overview',
			use_cases:
				'always, introduction, explain tsrx, compare jsx, language model context, runtime targets',
			content: `# TSRX Overview

TSRX is a TypeScript language extension for authoring declarative UI in .tsrx files. It adds a small set of syntax forms on top of TypeScript, while letting each target compiler define the runtime semantics.

Core ideas:
- \`component\` is the recommended way to write a component: \`component Header(title: string) @{ <h1>{title}</h1> }\`. Each parameter is one prop. React, Preact, Solid, Vue, and Hono compile it. Ripple and Octane do not compile it yet, so write components as TypeScript functions there. Use a JSX statement container, \`@{ ... }\`, when the body is mostly TSRX setup plus one rendered output.
- JSXElement, JSXFragment, JSXText, JSXExpressionContainer, attributes, and spreads use the standard JSX node family.
- A mixed setup/template scope must finish with exactly one output node: a JSXElement, JSXFragment, or JSX control-flow expression. Wrap plain text, expression containers, or multiple siblings in a fragment.
- Template control flow uses directive expressions: \`@if\`, \`@for\`, \`@switch\`, and \`@try\`; every directive body uses a \`{...}\` template block.

The core language docs should stay target-neutral. After identifying the active runtime target, use target-specific docs, prompts, or skills for runtime imports, bundler setup, and semantics that are not defined by TSRX itself.

Source: website-tsrx/src/pages/specification.tsrx`,
		},
		{
			slug: 'components',
			title: 'Components',
			use_cases:
				'components, functions, props, children, authoring .tsrx files, jsx return syntax, component declarations, component keyword, function components, async components, forwardRef, renders types, TSRX4004, TSRX4005, TSRX4006, TSRX4007, TSRX4008, TSRX4009',
			content: `# Components

Write a component with the \`component\` keyword. Each parameter is one prop, with its type beside it. The body is a function's body: \`{ ... }\` with a \`return\`, or a JSX statement container, \`@{ ... }\`, when setup and output should live together.

Check the target first. React, Preact, Solid, Vue, Hono, and Hono DOM compile \`component\`. Ripple and Octane do not compile it yet, so write functions there, as in "Function components" below.

\`\`\`tsrx
export component Button(label: string, onClick: () => void) @{
  <button {onClick}>{label}</button>
}
\`\`\`

Render it as an element, and pass its props by name, in any order: \`<Button label="Save" onClick={save} />\`.

Inside \`@{ ... }\`, put any setup statements first and end with one rendered output node. No JavaScript setup can appear after that output.

If a plain \`{ ... }\` body contains setup statements followed by bare TSRX output, add the missing \`@\` before the opening brace. Plain \`{ ... }\` is JavaScript; \`@{ ... }\` is the statement-container form.

## Props are parameters

\`\`\`tsrx
component Field(
  label: string, // a required prop
  hint?: string, // an optional prop
  size: number = 20, // a default, so a caller can leave it out
  'aria-label' as ariaLabel?: string, // a name that isn't an identifier
  range as { min, max }: Range, // destructured
  ...rest: InputProps // every other prop
) {
  if (min > max) return null;

  return <input title={hint ?? label} aria-label={ariaLabel} {size} {...rest} />;
}
\`\`\`

- Never write a props object. \`component Field(props: FieldProps)\` compiles, but it declares one prop named \`props\`, and \`component Field({ label }: FieldProps)\` is the \`TSRX4005\` error. To keep an existing props type, collect every prop in a rest parameter: \`component Field(...props: FieldProps)\`.
- Every parameter needs a type, also one with a default and the rest parameter (\`TSRX4005\`).
- \`as\` gives a prop another name in the body: \`class as className?: string\` is the \`class\` prop, read as \`className\`. A string, a reserved word such as \`class\`, and a destructuring pattern need an \`as\`. The \`?\`, the type, and the default come after the new name.
- \`...rest: T\` comes last. It holds the props that no other parameter names, and \`T\` is their type.
- \`children\` is a prop like any other. A component that takes nested content has to declare it, with the target's own type for it, such as \`children?: ReactNode\` on React.
- \`ref\` is a prop too, so there is no \`forwardRef\`. A component can take one only where the target passes it to components. React does from version 19, and Preact from version 11.
- A component can't assign to a prop, and two parameters can't take the same prop (\`TSRX4005\`).
- Type parameters come after the name: \`component List<T>(items: T[]) @{ ... }\`.

## Rules a function doesn't have

- Never call a component. \`Header()\` is a type error, so write \`<Header />\`.
- Never declare one directly inside another component or a hook (\`TSRX4008\`). Declare it at module level and pass it what it needs as props.
- There is no \`async component\` (\`TSRX4004\`), and \`await\` in a component is an error. A component that uses \`await\` has to be an \`async function\`, on a target that supports one: React, Preact, and Hono's server mode do.
- A name is required and starts with a capital letter, and there is no return type (\`TSRX4004\`). There is no anonymous, arrow, or expression form.
- Every path returns a value. To render nothing, \`return null;\`.
- In a \`{ ... }\` body, output needs a \`return\`. An element left as a statement there is the \`TSRX2010\` error.
- A component has no \`this\` (\`TSRX4009\`).
- \`component\` and \`renders\` work in \`.tsrx\` files only, never in \`.ts\` or \`.tsx\` files.

Some of these are type errors, which come from the type checker and not from a build, so run \`tsrx-tsc --noEmit\` as well.

## Render types

\`renders\` says what a component renders, or what a prop accepts:

\`\`\`tsrx
component Header(title: string) @{
  <h1>{title}</h1>
}

component AccountHeader(name: string) renders Header @{
  <Header title={name} />
}

component Page(header: renders Header, children: renders* Section) @{
  <main>
    {header}
    {children}
  </main>
}
\`\`\`

- \`renders Header\` is one element of \`Header\`, or of a component that declares it renders \`Header\`. \`renders? Header\` also allows nothing. \`renders* Header\` allows any number, or none.
- It goes in two places: after a component's parameters, with no colon, and in a type, such as a parameter's type or a type alias.
- It takes the name of a \`component\`, \`'svg'\`, or a union of these in parentheses: \`renders (Header | Banner)\`. It also takes a type parameter. Anything else is the \`TSRX4006\` error. A function component's name is a type error.
- A type parameter stands for the type of an element, not for a component. It needs a bound that the target can render, or it is a type error (\`TS2344\`): \`component Box<T extends ReactNode>(children: T) renders T\`. It can't follow \`renders*\`, and it can only be in a union with other type parameters (\`TSRX4006\`).
- After a component's parameters, a type parameter has to be alone, and be the type of \`children\` (\`TSRX4006\`). The component then renders its children as they are.
- A prop of type \`renders? Header\` or \`renders* Header\` can be empty, but the caller still has to pass it. Add a \`?\` to the prop to let a caller leave it out: \`children?: renders* Section\`.
- Render types are only types. A build removes them, and the type checker checks them.

## Function components

A component can also be a function that returns TSRX: \`function Header({ title }: { title: string }) @{ <h1>{title}</h1> }\`. Function components are kept for compatibility and migration, and aren't recommended for new code. They keep working on every target. Both forms can be used in one file, so do not convert existing components unless the user asks.

Three places still need a function: Ripple and Octane, which report \`component\` as \`TSRX4007\` or as a syntax error; a component that uses \`await\`; and \`.ts\` and \`.tsx\` files. For Ripple and Octane, write \`component Name(title: string) @{ ... }\` as \`function Name({ title }: { title: string }) @{ ... }\`, and leave out \`renders\`.

If another target reports a syntax error at the word \`component\`, such as \`TS1434\`, the project's TSRX packages are older than the syntax. Update them.

Source: website-tsrx/src/pages/specification.tsrx#components`,
		},
		{
			slug: 'text-and-template-expressions',
			title: 'Text and Template Expressions',
			use_cases:
				'text children, jsx text, comments, string literals, expression containers, script elements, raw text',
			content: `# Text and Template Expressions

Static text is JSXText and can be written directly between tags. Dynamic values use normal JSX expression containers.

\`\`\`tsrx
component Greeting(name: string) @{
  <>
  <h1>Hello</h1>
  <p>{name}</p>
  </>
}
\`\`\`

JavaScript comments are also allowed between template children and are not rendered. Use braces for JavaScript expressions, including string literals that should be evaluated as JavaScript.

An \`@\` right before \`{\` opens a \`@{ ... }\` code block, in children too, so \`<p>@{user.name}</p>\` runs \`user.name\` as a statement and renders nothing (the \`TSRX2035\` warning). To render an \`@\` and then a value, write \`<p>&#64;{user.name}</p>\`, \`\`<p>{\`@\${user.name}\`}</p>\`\`, or \`<p>{'@' + user.name}</p>\`.

A \`<script>\` body is raw text, like a \`<style>\` body, in a template and in plain TSX: everything up to \`</script>\`, kept as written, with its comments, \`<\`, \`>\`, character references, and line breaks. \`{…}\` in it is text, not an expression container: \`<script>{code}</script>\` is a script whose text is \`{code}\`. The body ends at \`</script\`, optional whitespace, and \`>\`; any other \`</script\` in it, in any letter case, is the \`TSRX1004\` error, so write \`<\\/script\` instead. For a body computed at runtime, use the target's property on a self-closing \`<script>\`: \`dangerouslySetInnerHTML={{ __html: code }}\` in React, Preact, and Hono, \`innerHTML={code}\` in Solid and Vue. Whether a script runs is each target's decision.

Specification grammar:

\`\`\`text
${template_expression_grammar}

${script_grammar}
\`\`\`

Source: website-tsrx/src/pages/specification.tsrx#templates, website-tsrx/src/pages/specification.tsrx#script`,
		},
		{
			slug: 'expression-values',
			title: 'Expression Values',
			use_cases:
				'fragments, pass template as prop, return template from helper, render props, expression position jsx',
			content: `# Expression Values

TSRX uses JSX-shaped expression values. A single JSXElement can be assigned, passed, or returned directly. Use a JSXFragment when the value needs multiple children, or use a JSX statement container when setup needs to produce one final output.

\`\`\`tsrx
component App() @{
  const title = <span class="title">Settings</span>;
  const badge = (label: string) => @{
    const normalized = label.trim();

    <span class="badge">{normalized}</span>
  };

  <Card title={title}>{badge('New')}</Card>
}
\`\`\`

\`@{ ... }\` is a JSX statement container. A normal JSX fragment, element body, or control-flow branch can also contain setup before output, but that scope must still end with one output node. Use a fragment when the output is text, an expression container, or multiple siblings.

When generating code, prefer \`component Name(title: string) @{ ... }\` for component bodies that need hooks, setup, guard returns, and final template output together. On Ripple and Octane, which do not compile \`component\` yet, write \`function Name({ title }: { title: string }) @{ ... }\`. Do not silently drop the \`@\`; the compiler treats plain braces as a normal JavaScript function body.

Specification grammar:

\`\`\`text
${expression_value_grammar}
\`\`\`

Source: website-tsrx/src/pages/specification.tsrx#expression-values`,
		},
		{
			slug: 'control-flow',
			title: 'Control Flow',
			use_cases:
				'if else, for loops, switch, try catch, conditional rendering, lists, guard returns',
			content: `# Control Flow

Template control flow uses directive-prefixed expressions inside JSX children.

\`\`\`tsrx
component List(items: string[]) @{
  <>
  @if (items.length === 0) {
    <p>No items</p>
  } @else {
    <ul>
      @for (const item of items.filter(Boolean); index i; key item) {
        <li>{item}</li>
      } @empty {
        <li>No items</li>
      }
    </ul>
  }
  </>
}
\`\`\`

Use normal function returns for guard exits before entering template output. Filter a collection before passing it to \`@for\` when some items should not render, and use \`@empty { ... }\` for the no-items fallback.

\`return\` statements are not template output. Put guard returns before the JSX statement container or return value, or render conditionally with \`@if\`. Inside TSRX \`@if\` branches and \`@for ... of\` loops, direct \`continue\`, \`break\`, and \`return\` statements are invalid. Inside a TSRX \`@switch\` case body, both \`break\` and \`return\` are invalid because cases are isolated template blocks.

TSRX rendering supports \`@for ... of\` list loops. Regular \`for\`, \`for...in\`, \`while\`, and \`do...while\` loops are not rendering constructs. Move imperative loops into setup code, a nested function, event handler, effect, or helper where normal JavaScript control-flow rules apply.

Source: website-tsrx/src/pages/features.tsrx#for`,
		},
		{
			slug: 'style-and-server',
			title: 'Style and Server Extensions',
			use_cases:
				'style expressions, scoped css, scoped style blocks, sibling scope, sibling-scoped styles, $class, apply, themes, class maps, :global, global selectors, unscoped selectors, escape scoping, third-party component styles, page-level styles, style diagnostics, module server, submodule imports, compile-time identifiers, ripple server modules, octane rpc, server functions',
			content: `# Style and Server Extensions

A \`<style>\` block written as template content is a standalone block. It is a child of an element or fragment, and that children list is its sibling scope: the block styles its siblings and everything below them, and it never styles the element that contains it. The compiler rewrites every selector in the block to require a hash class: a class it adds to each element the block reaches, so the selectors match only there. Sibling blocks share one hash class; a nested children list with blocks of its own gets a hash class of its own. Every element gets the hash class of each scope around it, outer first. A \`<style>\` block is an output node, so in a \`@{ ... }\` or control-flow body wrap it with its output in a fragment (\`<><style>...</style><div /></>\`); a lone block there is an error. A block inside an \`@if\` or \`@for\` branch styles only the elements that branch renders. Its CSS is still always part of the file's stylesheet, whether or not the branch ever renders, because CSS is static. Raw CSS in \`<style>\` is TSRX template syntax: a block with CSS in it outside every \`@{ ... }\` and control-flow body is an error; in plain TSX write \`<style>{css}</style>\`, an ordinary element. A standalone block at module scope is an error: assign it instead.

\`\`\`tsrx
${style_scope_example}
\`\`\`

Assign a \`<style>\` block to get an object: \`$class\` (the block's hash class, preceded by the \`$class\` of every block it applies) plus one property per class name (\`styles.card\`). Every assigned block is a theme and keeps every selector, element and descendant selectors included: \`$class\` is an ordinary string that any JavaScript use can carry to an element. \`<style apply={theme} />\` adds \`theme.$class\` to every element of a scope, \`<style apply={theme}>...</style>\` also declares local rules that come after the theme's and so win at equal specificity, and \`class={theme.$class}\` adds it to one element. \`apply\` takes an identifier, a member expression, or an array of those, and every target must be an assigned block that is imported or declared before the applying block.

\`\`\`tsrx
${style_theme_example}
\`\`\`

Later rules win: CSS is output in source order, outer first. Outer before inner: a scope's sheets come before the sheets of the scopes nested in it. Applied theme before the block that applies it: an applied block's CSS always comes before the CSS of the block that applies it. Source order within a scope: the later block wins.

\`:global(...)\` marks the wrapped part of a selector as unscoped: it gets no hash class, everything outside the parentheses is still scoped, and it may only start or end a selector (\`TSRX3011\` otherwise). Bare \`:global(.toast)\` outputs \`.toast\`, a page-wide rule that matches anywhere on the page. Prefixed \`.card :global(.note)\` outputs \`.card.<hash> .note\`: only elements below the scoped \`.card\`, a child component's internals included, never upward. Leading \`:global(.theme-dark) .card\` outputs \`.theme-dark .card.<hash>\`, and compound \`.card:global(.is-open)\` outputs \`.card.<hash>.is-open\`. The block form \`:global { .toast { ... } body { ... } }\` drops its wrapper (left behind as a comment) and outputs \`.toast { ... } body { ... }\`, several page-wide rules at once. Both forms work with CSS nesting: \`.card { :global { .note { ... } } }\` and \`.card { :global(.note) { ... } }\` both output \`.card.<hash> { .note { ... } }\`, the same reach as the prefixed form with the scoped prefix written once, while plain nesting \`.card { .note { ... } }\` outputs \`.card.<hash> { .note.<hash> { ... } }\`, both parts scoped. A scoped rule adds one hash class to its first compound only; later compounds get \`:where(.<hash>)\`, which adds no specificity. So a scoped \`.note.<hash>\` (0,2,0) beats a bare \`:global(.note)\` (0,1,0) from anywhere, a \`theme.$class\` or class-map rule carries its hash and beats a bare global too, and a prefixed \`.card.<hash> .note\` (0,3,0) beats a child's own \`.note.<hash>\`.

Prefer passing \`theme.$class\` (or a class-map entry) as a prop over \`:global\` for a child you own: the dependency is a visible prop, the child decides which elements receive it, renaming a class inside the child cannot silently break the parent, and the hash keeps the rule on the elements that carry it. With \`:global\` the child has no say and cannot see who styles it. To style several of a child's classes, nest one \`:global { ... }\` block under your scoped selector. Never write a bare \`:global\` selector or a top-level \`:global { ... }\` block for anything but page-level elements.

| I want to ... | Use ... |
| --- | --- |
| Style my own elements | A \`<style>\` block beside them; nothing global |
| Let a child component pick up my styles | Pass \`theme.$class\` or \`theme.card\` as a prop |
| Style a child I cannot change (third-party, rendered HTML) | \`.wrapper :global(.their-class)\`, or \`.wrapper { :global { ... } }\` for several classes; scoped prefix first, keep it narrow |
| React to page-level state | \`:global(.theme-dark) .card\` or \`:global([data-theme='dark']) .card\` |
| Style my element with a class another library toggles | \`.card:global(.is-open)\` |
| Page-wide rules (\`body\`, resets, fonts) | A \`.css\` file; a bare \`:global(body)\` works but hides a global sheet in a component |

\`module server { ... }\` declares an explicit server-oriented submodule in the Ripple and Octane host profiles. Ripple exposes proposal-aligned imports such as \`import { load } from server\`; Octane uses the file-local module specifier \`import { load } from 'server'\` for RPC imports. Transport, serialization, and runtime behavior remain target-defined.

For Octane compiler, runtime, and validation guidance, use the Octane target documentation at https://octanejs.dev/llms.txt. The MCP \`compile-tsrx\` tool does not expose an Octane target.

The nested module scope gives host compilers and tooling a structural boundary for isolation and static analysis, including rejecting implicit cross-boundary captures and keeping server-only dependencies out of client output. It is not interchangeable with a target-specific \`"use server"\` directive.

Specification grammar:

\`\`\`text
${style_grammar}

${server_extension_grammar}
\`\`\`

Static constraints on style blocks, with their diagnostic codes:

\`\`\`text
${style_static_constraints}
\`\`\`

The identifier-source import production describes Ripple's proposal-aligned form. Octane's quoted \`'server'\` specifier uses the ordinary TypeScript import grammar.

Source: website-tsrx/src/pages/specification.tsrx#server-profile`,
		},
		{
			slug: 'dynamic-elements-and-components',
			title: 'Dynamic Elements and Components',
			use_cases:
				'dynamic elements, dynamic components, dynamic tag syntax, runtime tag, runtime component, removed <@tag syntax, removed Dynamic component',
			content: `# Dynamic Elements and Components

Use the dynamic tag syntax \`<{expression}>\` when the element tag or component constructor is chosen at runtime. The expression can evaluate to a string tag name or a component value, and a non-self-closing element repeats the same expression in its closing tag: \`</{expression}>\`. No import is required; each target compiler lowers the form to its own runtime helper.

\`\`\`tsrx
type Tag = 'section' | 'article';

export component Panel(title: string, as: Tag = 'section') @{
  <{as} className="panel">
    <h2>{title}</h2>
  </{as}>
}
\`\`\`

The tag expression can be a string tag name or a component value:

\`\`\`tsrx
const Body = expanded ? ExpandedBody : CompactBody;

<{Body} item={item} />
\`\`\`

The tag expression must be an identifier (\`tag\`), a member access including chains (\`props.as\`, \`this.tag\`, \`registry[name]\`, \`items[0]\`, where each computed key is an identifier, a string or number literal, or a member access), or a string literal (\`'section'\`). Any other expression is a compile error: a conditional, \`||\`, \`??\` or \`&&\`, parentheses and type-only wrappers (\`as\`, \`satisfies\`, \`!\`), optional member access, calls, \`new\`, spreads, string concatenation, template literals, assignments, sequences, functions, elements, and literals other than strings. A non-self-closing element repeats the expression in its closing tag, so compute anything more above the element and use the result: \`const Tag = c ? Child : Fallback;\` followed by \`<{Tag} />\`.

For React host classes, use \`className\`. For Preact, Solid, Vue, and Ripple host classes, use \`class\`.

Do not use removed dynamic tag syntax such as \`<@tag />\` or \`<@Component />\`, and do not import a runtime \`Dynamic\` component with an \`is\` prop. Use \`<{tag}>\` instead.

Source: website-tsrx/src/pages/features.tsrx#dynamic`,
		},
		{
			slug: 'target-integration',
			title: 'Target Integration',
			use_cases:
				'runtime target, compiler package, target-specific setup, runtimeImports, direct runtime dependency, skills, runtime semantics',
			content: `# Target Integration

TSRX authoring syntax is shared, but output and runtime semantics are target-defined.

The core MCP server should detect the target, then hand off runtime-specific questions to a target-specific skill, prompt, resource set, or compiler-backed tool.

Target-specific layers should own:
- package installation and bundler setup
- runtime imports and helper APIs
- compiler warnings and semantic restrictions
- examples that depend on a specific rendering runtime

Compiler-package helper imports are the default. If a target compiler or build integration uses \`runtimeImports: 'direct'\`, the package that owns the source or generated modules must declare the matching standalone runtime as a direct production dependency:

- React: \`@tsrx/react-runtime\`
- Preact: \`@tsrx/preact-runtime\`
- Solid: \`@tsrx/solid-runtime\`
- Vue: \`@tsrx/vue-runtime\`

Build tools may bundle these helpers or leave their bare imports external, but they do not provide the runtime package. It must be resolvable during the build; do not rely on hoisting or on a compiler's transitive dependency.

When helping in an existing project, detect the target before generating code. If no target-specific layer is available, stay within target-neutral TSRX syntax and ask for confirmation before assuming runtime APIs.

Source: website-tsrx/src/pages/getting-started.tsrx#direct-runtime-imports`,
		},
		{
			slug: 'tooling',
			title: 'Tooling',
			use_cases:
				'typescript plugin, typecheck, prettier, eslint, vscode, editor setup, diagnostics',
			content: `# Tooling

Common TSRX tooling packages:

- \`@tsrx/typescript-plugin\` for TypeScript integration and \`tsrx-tsc\`.
- \`@tsrx/prettier-plugin\` for formatting .tsrx files.
- \`@tsrx/eslint-plugin\` for linting.
- language server and editor integration packages for diagnostics, hover, completion, and definitions.

Use the project package manager and match the active target runtime's compiler and bundler integration.

Source: website-tsrx/src/pages/getting-started.tsrx#tooling-install`,
		},
	];

	const output = `// This file is generated by packages/tsrx-mcp/scripts/generate-docs-index.js.
// Do not edit it directly.

/** @typedef {{ slug: string, title: string, use_cases: string, content: string }} DocumentationSection */

/** @type {DocumentationSection[]} */
export const documentation_sections = ${JSON.stringify(docs, null, '\t')};
`;

	return prettier.format(output, {
		parser: 'babel',
		singleQuote: true,
		useTabs: true,
	});
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	fs.writeFileSync(generated_docs_path, await generate_docs_index());
}
