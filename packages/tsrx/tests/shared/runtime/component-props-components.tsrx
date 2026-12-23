// Shared runtime fixtures for the props of `component` declarations. Each
// platform's vite plugin compiles this file with its own compiler when the
// platform's `runtime.test.tsrx` imports it. The runner mounts each one,
// passes it other props, and reads the text again: a component that read a
// prop at setup would show the first one.

const fallback = { tone: 'plain', range: { min: 1 } };

export component Names(
	title: string,
	hint?: string,
	'aria-label' as label?: string,
	'data-tone' as tone: string = 'none',
) @{
	<p>{`${title} ${hint} ${label} ${tone}`}</p>
}

// `wide` reads another prop, `step` and `tone` aren't literals.
export component Defaults(
	size: string = 'm',
	wide: boolean = size === 'l',
	step: number = -1,
	tone: string = fallback.tone,
	items: string[] = [],
) {
	return <p>{`${size} ${wide} ${step} ${tone} ${items.length}`}</p>;
}

export component Patterns(
	point as {
		x,
		at: { y },
	}: { x: number; at: { y: number } },
	range as { min, max = min + x, ...others }: Record<string, number> = fallback.range,
	pair as [first, second = first, ...more]: string[] = ['a'],
) @{
	<p>{`${x} ${y} ${min} ${max} ${Object.keys(others)} ${first} ${second} ${more.length}`}</p>
}

export component Rest(title: string, ...rest: Record<string, unknown>) @{
	<p {...rest}>{`${title} ${Object.keys(rest).sort()}`}</p>
}

export component RestPattern(
	title: string,
	...{
		id,
		name: { first = title },
		...others
	}: Record<string, any>
) @{
	<p>{`${title} ${id} ${first} ${Object.keys(others)}`}</p>
}

export component AllProps(...props: { title: string; count: number }) {
	return <p>{`${props.title} ${props.count}`}</p>;
}

// The names a scope declares again are its own: the row's `title`, the index
// `size`, and the function's `size`.
export component Scopes(title: string, size: number, items: { name: string }[]) @{
	const label = (size: string) => `${title}-${size}`;
	<div>
		@for (const { name: title } of items; index size; key title) {
			<i>
				{size}
				{title}
			</i>
		}
		@if (size > 1) {
			const title = 'big';
			<b>{title}</b>
		} @else {
			<b>{title}</b>
		}
		<u>{label('x')}</u>
	</div>
}

component Bold(text: string) @{
	<b>{text}</b>
}

export component Tags(
	text: string,
	Tag: typeof Bold = Bold,
	tags as { Mark }: { Mark: typeof Bold },
) @{
	<p>
		<Tag {text} />
		<Mark text={`${text}!`} />
	</p>
}

export component Card(title: string, children?: unknown) @{
	<section>
		<h2>{title}</h2>
		{children}
	</section>
}

// Vue reads the default of `children` where the component renders them.
export component ChildrenDefault(
	label: string = fallback.tone,
	range as { min }: { min: number } = fallback.range,
	'data-tone' as tone: string,
	children: unknown = <i>{`${label} ${min} ${tone}`}</i>,
) @{
	<p>{children}</p>
}

export default component Page(title: string) @{
	<Card title={`${title}?`}>
		<Bold text={title} />
	</Card>
}

export const tags = { Mark: Bold };
