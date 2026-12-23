import { highlight_tsrx } from '../lib/code-highlight.ts';

const FUNCTION_PROPS_HTML = highlight_tsrx(
	`function Avatar({ name, size = 32 }: { name: string; size?: number }) @{
  <img src={avatarUrl(name)} alt={name} width={size} />
}`,
);

const COMPONENT_PROPS_HTML = highlight_tsrx(
	`component Avatar(name: string, size: number = 32) @{
  <img src={avatarUrl(name)} alt={name} width={size} />
}`,
);

const PARAMETERS_HTML = highlight_tsrx(
	`component Field(
  label: string, // a required prop
  hint?: string, // an optional prop
  size: number = 20, // a default
  'aria-label' as ariaLabel?: string, // a name that isn't an identifier
  range as { min, max }: Range, // destructured
  ...rest: InputProps // everything else
) {
  if (min > max) return null;

  return <input title={hint ?? label} aria-label={ariaLabel} {size} {...rest} />;
}`,
);

const MENU_HTML = highlight_tsrx(
	`component MenuItem(label: string) @{
  <li>{label}</li>
}

component Menu(children: renders* MenuItem) @{
  <ul>{children}</ul>
}

component SignOutItem() renders MenuItem @{
  <MenuItem label="Sign out" />
}`,
);

const RENDER_TYPES_HTML = highlight_tsrx(
	`type Slots = {
  header: renders Header; // one Header
  notice: renders? Banner; // a Banner, or nothing
  children: renders* Section; // any number of Sections, or none
  lead: renders (Header | Banner); // either one
  icon: renders 'svg'; // an <svg> element
};`,
);

const CONTROL_FLOW_HTML = highlight_tsrx(
	`component AccountMenu(links: string[], signedIn: boolean) renders Menu @{
  <Menu>
    @for (const link of links) {
      <MenuItem label={link} />
    }
    @if (signedIn) {
      <SignOutItem />
    }
  </Menu>
}`,
);

export function BlogBringingBackComponentPage() @{
	<>
		<head>
			<title>Bringing back component | TSRX Blog</title>
			<meta
				name="description"
				content="The component keyword is back in TSRX, and this time it comes with renders."
			/>
		</head>
		<div class="app-shell">
			<div class="page-shell">
				<header class="masthead">
					<a class="brand-lockup" href="/" aria-label="TSRX home">
						<img class="header-logo" src="/images/tsrx-mark.svg?v=4" alt="TSRX logo" />
					</a>
					<nav class="masthead-nav">
						<a href="/getting-started">Getting Started</a>
						<a href="/features">Features</a>
						<a href="/specification">Specification</a>
						<a href="/playground">Playground</a>
						<a href="/blog" aria-current="page">
							Blog
						</a>
						<a href="https://discord.gg/HCYpT5QHQR" target="_blank" rel="noopener noreferrer">
							Discord
						</a>
						<a href="https://github.com/tsrx-org/tsrx" target="_blank" rel="noopener noreferrer">
							GitHub
						</a>
						<a href="/llms.txt" target="_blank" rel="noopener noreferrer">
							llms.txt
						</a>
					</nav>
				</header>
				<main class="article-shell">
					<a class="back-link" href="/blog">
						Back to blog
					</a>
					<article>
						<header class="article-header">
							<p class="eyebrow">December 23, 2026</p>
							<h1>Bringing back component</h1>
							<p class="lead">
								Happy to announce that <code>component</code> is back in TSRX, and this time it
								comes with <code>renders</code>.
							</p>
						</header>
						<p>
							We removed the <code>component</code> keyword{' '}
							<a href="/blog/simplifying-tsrx-after-feedback">back in May</a>. The new one is quite
							different though. Its props are just parameters and it can say what it renders, so
							it's now how we recommend writing components in TSRX.
						</p>
						<p>
							So why now? Models are far better with syntax than they were back then, so we don't
							need to hold back on it like we used to. And now that agents are writing so much of
							the code, hard constraints are more important than ever. The more the compiler can
							catch for them, the better.
						</p>
						<p>
							It's also not a new idea. Flow has had{' '}
							<a
								href="https://flow.org/en/docs/react/component-syntax/"
								target="_blank"
								rel="noopener noreferrer"
							>
								component syntax
							</a>{' '}
							and{' '}
							<a
								href="https://flow.org/en/docs/react/render-types/"
								target="_blank"
								rel="noopener noreferrer"
							>
								render types
							</a>{' '}
							for a while now and they've been a big success there, so we followed their lead.
						</p>
						<h2>Props are just parameters</h2>
						<p>
							With a function component, you end up writing every prop twice. Once to destructure it
							and once for its type:
						</p>
						<pre class="code-block">
							<code innerHTML={FUNCTION_PROPS_HTML} />
						</pre>
						<p>
							With <code>component</code> you only write it once:
						</p>
						<pre class="code-block">
							<code innerHTML={COMPONENT_PROPS_HTML} />
						</pre>
						<p>
							You use it in exactly the same way, it's still <code>{'<Avatar name="Ada" />'}</code>.
							You can also have optional props and defaults, and you can rename them, destructure
							them or grab the rest:
						</p>
						<pre class="code-block">
							<code innerHTML={PARAMETERS_HTML} />
						</pre>
						<p>
							Oh, and <code>ref</code> is just another prop, so there's no <code>forwardRef</code>.
							You'll need React 19 for that, or a target that passes <code>ref</code> as a prop.
						</p>
						<h2>Saying what you render</h2>
						<p>
							This is the big one. TypeScript gives every JSX element the same type. So if you have
							a <code>Menu</code> that should only ever contain <code>MenuItem</code> elements, you
							can write that in your docs, but nothing stops someone from putting something else in
							there. Now you can do this:
						</p>
						<pre class="code-block">
							<code innerHTML={MENU_HTML} />
						</pre>
						<p>
							If you put an <code>{'<h1>'}</code> in that <code>Menu</code>, you get a type error.{' '}
							<code>SignOutItem</code> is fine though, because it says that it renders a{' '}
							<code>MenuItem</code>.
						</p>
						<p>
							It has to stick to that too. If an agent comes along and wraps it in a{' '}
							<code>{'<div>'}</code>, you get the error in <code>SignOutItem</code>, rather than
							everywhere that uses it.
						</p>
						<p>
							There's also <code>renders?</code> for when it might render nothing, and{' '}
							<code>renders*</code> for any number of them. You can use all of these in your own
							types:
						</p>
						<pre class="code-block">
							<code innerHTML={RENDER_TYPES_HTML} />
						</pre>
						<p>
							Control flow works with this as well. An <code>@if</code> without an{' '}
							<code>@else</code> is <code>renders?</code>, and an <code>@for</code> is{' '}
							<code>renders*</code>, so you can use both inside a <code>Menu</code>:
						</p>
						<pre class="code-block">
							<code innerHTML={CONTROL_FLOW_HTML} />
						</pre>
						<p>They're only types, so none of this ends up in your bundle.</p>
						<h2>The compiler can be stricter</h2>
						<p>
							Now that the compiler knows what is a component and what isn't, it can stop you from
							doing things that you really shouldn't be doing. You'll get an error if you call a
							component like a function, or if you create one inside another component or a hook, as
							it'd lose its state on every render. You'll also get one if you forget to return
							something, use <code>this</code> or reassign a prop.
						</p>
						<p>
							If you're using Solid, you can use your props directly without losing reactivity. The
							compiler turns <code>title</code> into <code>props.title</code> for you.
						</p>
						<h2>What about function components?</h2>
						<p>
							Function components still work, so your existing code and the libraries you use will
							carry on working as they did before. We just don't recommend them for new code
							anymore. We're keeping them around for compatibility, and so that migrating is easy.
						</p>
						<p>
							You can use both in the same file and they can render each other, so there's no need
							to move everything over in one go.
						</p>
						<p>
							<code>component</code> only works in <code>.tsrx</code> files, and it's only a keyword
							if there's a name straight after it on the same line. If you already have a variable
							called <code>component</code>, that's fine.
						</p>
						<p>
							Both <code>component</code> and <code>renders</code> work with React, Preact, Solid,
							Vue and Hono. Prettier and the editor extensions support them too.
						</p>
						<p>
							If you'd like to know more, check out the <a href="/features#components">docs</a>. If
							you have any feedback, come and tell us on{' '}
							<a href="https://discord.gg/HCYpT5QHQR" target="_blank" rel="noopener noreferrer">
								Discord
							</a>
							!
						</p>
					</article>
				</main>
				<footer class="site-footer">
					<p>Released under the MIT License.</p>
					<p>Copyright © 2025-present Dominic Gannaway</p>
				</footer>
			</div>
		</div>
		<style>
			.page-shell {
				width: min(1040px, calc(100vw - 2rem));
				margin: 0 auto;
				padding: 1rem 0 4rem;
			}

			.masthead-nav a:hover,
			.back-link:hover,
			article a:hover {
				color: #5e2cff;
			}

			h1 {
				margin: 0;
				font-size: clamp(2.6rem, 8vw, 5.5rem);
				line-height: 0.95;
				letter-spacing: 0;
			}

			.lead {
				margin: 1.2rem 0 0;
				font-size: 1.25rem;
				line-height: 1.65;
				color: rgba(26, 22, 64, 0.72);
			}

			article p {
				margin: 1rem 0 0;
				font-size: 1.08rem;
				line-height: 1.75;
				color: rgba(26, 22, 64, 0.76);
			}

			article h2 {
				margin: 2.25rem 0 0;
				font-size: clamp(1.55rem, 4vw, 2.05rem);
				line-height: 1.15;
				letter-spacing: 0;
			}

			article a {
				display: inline-block;
				margin: 0 0.18em;
				color: #5e2cff;
				font-weight: 700;
			}

			article p code,
			.lead code {
				display: inline-block;
				background: rgba(94, 44, 255, 0.1);
				color: #5e2cff;
				padding: 0.16em 0.48em;
				margin: 0 0.18em;
				border-radius: 4px;
				font-size: 0.92em;
			}

			.code-block {
				margin: 1rem 0 0;
			}

			.article-shell {
				width: min(760px, 100%);
				margin: 0;
				padding-top: 2.5rem;
			}
			.article-header {
				margin-bottom: 2rem;
			}
			.back-link {
				display: inline-flex;
				margin-bottom: 2rem;
				font-size: 0.95rem;
				font-weight: 700;
				color: #5e2cff;
			}
			.eyebrow {
				margin: 0 0 0.75rem;
				font-size: 0.78rem;
				font-weight: 700;
				text-transform: uppercase;
				letter-spacing: 0.08em;
				color: #5e2cff;
			}
			@media (max-width: 720px) {
				.page-shell {
					width: calc(100vw - 1.5rem);
					padding: 0.5rem 0 2rem;
				}

				.article-shell {
					padding-top: 2rem;
				}

				.lead,
				article p {
					font-size: 1rem;
				}
			}
		</style>
	</>
}
