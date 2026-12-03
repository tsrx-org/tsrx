import { createComponent, createVaporSSRApp, onMounted, ref } from 'vue';

// A dynamic tag's string resolves on the client against the component that
// renders it, by that component's name first. A component named after the
// element its tag renders rendered itself instead, where the server renders
// the element. Each component here stops at a depth of 3, so the test fails
// instead of overflowing the stack where it renders itself.

const tag = ref('button');
const depths = new Map<string, number>();

function depth(name: string) {
	const next = (depths.get(name) ?? 0) + 1;
	depths.set(name, next);
	return next;
}

function Button() @{
	const d = depth('Button');
	const source = d < 3 ? tag : { value: 'i' };
	<{source.value} class={'b' + d}>{'x'}</{source.value}>
}

function Section() @{
	const d = depth('Section');
	const t = d < 3 ? 'section' : 'i';
	<div class={'s' + d}>
		<{t}>{'y'}</{t}>
	</div>
}

const seen: string[] = [];

function Input() @{
	const d = depth('Input');
	const t = d < 3 ? 'input' : 'i';
	const field = ref<unknown>(null);
	onMounted(() => {
		seen.push(field.value instanceof HTMLElement ? field.value.tagName : String(field.value));
	});
	<{t} ref={field} class={'n' + d} />
}

// Slot content renders with the component that renders the slot current.
function Article(props: { children?: unknown }) @{
	const d = depth('Article');
	<div class={'a' + d}>{d < 3 ? props.children : null}</div>
}

function SlotHost() @{
	const t = 'article';
	<Article>
		<{t} class="in">{'w'}</{t}>
	</Article>
}

function Local() @{
	<b>{'local'}</b>
}

// A string a component registers resolves to that component, as before.
function Registered() @{
	<div>
		<{tag.value} class="r">{'z'}</{tag.value}>
	</div>
}
Object.assign(Registered, { components: { Button: Local } });

// A string that isn't an element name still renders the component itself.
function MyCard() @{
	const d = depth('MyCard');
	const t = d < 3 ? 'myCard' : 'i';
	<{t} class={'k' + d}>{'k'}</{t}>
}

// Rendered by a component with a render function that registers it under
// its element name: Vue resolves against that rendering component, by
// registration, so this still recurses as written.
function Kbd(props: { n?: number }) @{
	const n = props.n ?? 2;
	const t = 'kbd';
	<>
		@if (n > 0) {
			<{t} n={n - 1} />
		} @else {
			<b>{'leaf'}</b>
		}
	</>
}

const KbdParent = {
	__vapor: true,
	name: 'KbdParent',
	components: { Kbd },
	setup: () => ({}),
	render: () => createComponent(Kbd as never),
};

/** The container's markup without Vapor's anchor comments. */
function html() {
	return container.innerHTML.replace(/<!--[^]*?-->/g, '');
}

// Resolved by registration, not by its own name: still the component, as on
// main, here recursing on purpose.
function Tree(props: { depth: number }) @{
	const t = 'section';
	<>
		@if (props.depth > 0) {
			<{t} depth={props.depth - 1} />
		} @else {
			<b>{'leaf'}</b>
		}
	</>
}
Object.assign(Tree, { components: { Section: Tree } });

function TreeHost() @{
	<Tree depth={2} />
}

// Registered under its element name by itself: Vue's own-name check finds it
// first, but a minified build (no name) resolves the registration, so this
// recurses as written, as on main.
function Section2(props: { depth: number }) @{
	const t = 'section';
	<>
		@if (props.depth > 0) {
			<{t} depth={props.depth - 1} />
		} @else {
			<b>{'leaf'}</b>
		}
	</>
}
Object.defineProperty(Section2, 'name', { value: 'Section' });
Object.assign(Section2, { components: { section: Section2 } });

function Section2Host() @{
	<Section2 depth={2} />
}

// Named after the element and registering another component under that
// name: rendered as a minified build (no name) renders it, the registration.
function Mark() @{
	const d = depth('Mark');
	const t = d < 3 ? 'mark' : 'i';
	<{t} class={'q' + d}>{'q'}</{t}>
}
Object.assign(Mark, { components: { Mark: Local } });

// A component named `A`: `'A'` is its own name too, so it still renders
// itself, as on main.
function A() @{
	const d = depth('A');
	const t = d < 3 ? 'a' : 'i';
	<{t} class={'l' + d}>{'l'}</{t}>
}

// One that registers the upper-case name: left as on main, not the
// registered component.
function Label() @{
	const d = depth('Label');
	const t = d < 3 ? 'label' : 'i';
	<{t} class={'m' + d}>{'m'}</{t}>
}
Object.assign(Label, { components: { LABEL: Local } });

beforeEach(() => {
	tag.value = 'button';
	depths.clear();
	seen.length = 0;
});

describe('tsrx-vue a dynamic tag naming the element its component is named after', () => {
	it('renders the element, and follows the tag', async () => {
		await render(Button);
		expect(html()).toBe('<button class="b1">x</button>');
		tag.value = 'a';
		await flush();
		expect(html()).toBe('<a class="b1">x</a>');
		tag.value = 'button';
		await flush();
		expect(html()).toBe('<button class="b1">x</button>');
		expect(depths.get('Button')).toBe(1);
	});

	it('renders a string literal tag as the element', async () => {
		await render(Section);
		expect(html()).toBe('<div class="s1"><section>y</section></div>');
	});

	it('hands a ref on the tag the element', async () => {
		await render(Input);
		expect(container.querySelector('input.n1')).not.toBe(null);
		expect(seen).toEqual(['INPUT']);
	});

	it('renders the element in slot content of a component named after it', async () => {
		await render(SlotHost);
		expect(html()).toBe('<div class="a1"><article class="in">w</article></div>');
	});

	it('still renders a component registered under the element name', async () => {
		await render(Registered);
		expect(html()).toBe('<div><b class="r">local</b></div>');
		tag.value = 'a';
		await flush();
		expect(html()).toBe('<div><a class="r">z</a></div>');
	});

	it("still renders the component itself for a string that isn't an element name", async () => {
		await render(MyCard);
		expect(depths.get('MyCard')).toBe(3);
		expect(container.querySelector('i.k3')).not.toBe(null);
	});

	it('still renders the component a string resolves to by registration', async () => {
		await render(TreeHost);
		expect(html()).toBe('<b>leaf</b>');
	});

	it('still renders a component registered under the element name by itself', async () => {
		await render(Section2Host);
		expect(html()).toBe('<b>leaf</b>');
	});

	it('renders the registration of a component named after the element', async () => {
		await render(Mark);
		expect(html()).toBe('<b class="q1">local</b>');
		expect(depths.get('Mark')).toBe(1);
	});

	it('resolves against the rendering component, as Vue does', async () => {
		await render(KbdParent);
		expect(html()).toBe('<b>leaf</b>');
	});

	it("leaves a string whose upper case is the component's own name too", async () => {
		await render(A);
		expect(depths.get('A')).toBe(3);
		expect(html()).toBe('<i class="l3">l</i>');
	});

	it('leaves a string whose upper case the component registers', async () => {
		await render(Label);
		expect(depths.get('Label')).toBe(3);
		expect(html()).toBe('<i class="m3">m</i>');
	});

	// What `vapor-for-ssr.test.js` renders `Button` as on the server. A
	// dynamic tag at a component's root doesn't keep the server's nodes in
	// hydration, for any component: the client renders it again.
	it('hydrates the server markup into the element, and follows the tag', async () => {
		container.innerHTML = '<!--[--><button class="b1">x</button><!--]-->';
		const errors: unknown[] = [];
		const app = createVaporSSRApp(Button);
		app.config.errorHandler = (error) => {
			errors.push(error);
		};
		app.config.warnHandler = () => {};
		try {
			app.mount(container);
			await flush();
			expect(errors).toEqual([]);
			expect(html()).toBe('<button class="b1">x</button>');
			tag.value = 'a';
			await flush();
			expect(html()).toBe('<a class="b1">x</a>');
			expect(depths.get('Button')).toBe(1);
		} finally {
			app.unmount();
		}
	});
});
