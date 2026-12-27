/**
 * The cases for type checking `component` declarations and `renders` types,
 * shared by every target. `packages/content-mapper/tests/component-types.test.js`
 * runs them on TypeScript 7 and 5.9, against the library's source and against
 * its emitted declarations.
 *
 * Most come from Flow's `tests/render_types` and `tests/component_syntax`, with
 * the results those tests expect; the comment above a group names the file. The
 * rest cover what only TSRX has: directive blocks, `@{ … }` bodies and props.
 *
 * A line that must be an error ends with `// ERROR <code> <text>`: the error is
 * on that line and starts at that text. Any other error fails the test. Between
 * a component's children, where `//` is text, a JSX comment says it instead.
 */

/**
 * The library: components other modules use.
 */
export const COMPONENT_LIBRARY = `import type { Node } from './node.ts';

export component MenuItem() @{ <li /> }
export component BlueMenuItem() renders MenuItem @{ <MenuItem /> }
export component MaybeMenuItem() renders? MenuItem { return null; }
export component RendersMaybeMenuItem() renders MaybeMenuItem @{ <MaybeMenuItem /> }
export component MenuItems() renders* MenuItem { return null; }
export component Bar() @{ <b /> }
export component Foo() @{ <i /> }
export component Baz() renders Foo @{ <Foo /> }
export component Qux(on: boolean) renders (Foo | Bar) @{ @if (on) { <Foo /> } @else { <Bar /> } }
export component Icon() renders 'svg' @{ <svg /> }

export component Submenu(children?: renders* Submenu) @{ <ul>{children}</ul> }
export component Menu(children?: renders* MenuItem) @{ <ul>{children}</ul> }
export component Page(header: renders Foo, footer?: renders? (Foo | Bar)) @{ <main>{header}{footer}</main> }
export component Button(icon?: renders? 'svg') @{ <p>{icon}</p> }
export component Poly<T>(foo: T, bar: T[]) @{ <p>{String(foo)}{bar.length}</p> }
export component Props(
	label: string,
	hint?: string,
	size: 'm' | 'l' = 'm',
	'aria-label' as aria?: string,
	range as { min, max }: { min: number; max: number },
	...rest: { id?: string }
) {
	if (min > max) return null;
	return <p title={label} id={rest.id}>{hint}{size}{aria}</p>;
}

export type FooSlot = renders Foo;
export default component App() @{ <Menu><MenuItem /></Menu> }
`;

const IMPORTS = `import type { Node } from './node.ts';
import App, {
	MenuItem, BlueMenuItem, MaybeMenuItem, RendersMaybeMenuItem, MenuItems, Bar, Foo, Baz, Qux, Icon,
	Menu, Page, Button, Poly, Props, Submenu,
} from 'library';
import type { FooSlot } from 'library';
`;

/**
 * What a value typed `renders C` accepts.
 */
export const RENDER_TYPE_CASES = `${IMPORTS}
declare const on: boolean;

// render_types/renders_maybe.js
export const a1: renders? MenuItem = <MenuItem />;
export const a2: renders? MenuItem = <BlueMenuItem />;
export const a3: renders? MenuItem = <MaybeMenuItem />;
export const a4: renders? MenuItem = <Bar />; // ERROR TS2322 a4
declare const all: renders? (MenuItem | BlueMenuItem | MaybeMenuItem);
export const a5: renders? MenuItem = all;
declare const bad: renders? (MenuItem | BlueMenuItem | MaybeMenuItem | Bar);
export const a6: renders? MenuItem = bad; // ERROR TS2322 a6
declare const maybe: renders? MenuItem;
export const a7: renders MenuItem = maybe; // ERROR TS2322 a7
declare const maybe_union: renders? (MenuItem | Bar);
export const a8: renders MenuItem = maybe_union; // ERROR TS2322 a8
export const a9: renders? MenuItem = <RendersMaybeMenuItem />;
export const a10: renders MenuItem = <RendersMaybeMenuItem />; // ERROR TS2322 a10
export const a11: renders MenuItem | renders BlueMenuItem | null | undefined = <Bar />; // ERROR TS2322 a11
export const a12: renders? MenuItem = null;
export const a13: renders? MenuItem = false;
export const a14: renders? MenuItem = undefined;

// render_types/renders_star.js
export const b1: renders* MenuItem = null;
export const b2: renders* MenuItem = [null, [false, [undefined]]];
export const b3: renders* MenuItem = true; // ERROR TS2322 b3
export const b4: renders* MenuItem = <MenuItem />;
export const b5: renders* MenuItem = <BlueMenuItem />;
export const b6: renders* MenuItem = maybe;
export const b7: renders* MenuItem = [<MenuItem />, <BlueMenuItem />];
declare const items: Array<renders MenuItem>;
export const b8: renders* MenuItem = items;
export const b9: renders? MenuItem = <MenuItems />; // ERROR TS2322 b9
export const b10: renders* MenuItem = <MenuItems />;

// render_types/union_promotion.js and render_types/renders_to_renders.js
declare const foo: renders Foo;
declare const baz: renders Baz;
declare const qux: renders Qux;
declare const foo_bar: renders (Foo | Bar);
declare const baz_baz: renders (Baz | Baz);
declare const split: renders Foo | renders Bar;
export const c1: renders (MenuItem | Bar) = baz; // ERROR TS2322 c1
export const c2: renders (Foo | Bar) = foo_bar;
export const c3: renders (Foo | Bar) = foo;
export const c4: renders (Foo | Bar) = split;
export const c5: renders Foo | renders Bar = foo_bar; // ERROR TS2322 c5
export const c6: renders Bar = foo; // ERROR TS2322 c6
export const c7: renders Foo = baz;
export const c8: renders Baz = foo; // ERROR TS2322 c8
export const h1: renders? Baz = <Baz />;
export const h2: renders* Baz = [<Baz />];
export const h3: renders* Foo = [<Baz />];
export const c9: renders (Foo | Bar) = qux;
export const c10: renders (Foo | Baz) = qux; // ERROR TS2322 c10
export const c11: renders Foo = <Qux on />; // ERROR TS2322 c11
export const c12: renders Foo = baz_baz;
export const c13: renders Bar = baz_baz; // ERROR TS2322 c13
export const c14: renders (Foo | Baz) = baz_baz;
export const c15: renders (Foo | Baz) = foo_bar; // ERROR TS2322 c15
export const c16: renders Foo = Foo; // ERROR TS2322 c16
export const c17: Node = foo;
export const c18: Node = maybe;
export const c19: Node = items;

// render_types/import.js: an alias from another module
export const d1: FooSlot = <Foo />;
export const d2: FooSlot = <Baz />;
export const d3: FooSlot = <Bar />; // ERROR TS2322 d3

// render_types/fragment.js
export const e1: renders Foo = <><Baz /></>;
export const e2: renders Baz = <><Baz /></>;
export const e3: renders Bar = <><Baz /></>; // ERROR TS2322 e3
export const e4: renders* (Foo | Bar) = <><Foo /><Bar /></>;
export const e5: renders* Foo = <><Foo /><Bar /></>; // ERROR TS2322 e5
export const e6: renders Foo = <><Foo /><Foo /></>; // ERROR TS2322 e6
export const e7: renders? Foo = <>{on ? <Foo /> : null}</>;
// Lists with lists of their own type in them, or of another that has them.
type Nested = renders MenuItem | (renders Bar)[] | Nested[];
type Even = renders MenuItem | Odd[];
type Odd = renders Bar | Even[];
declare const nested: Nested[];
declare const even: Even;
export const e8: renders* MenuItem = <>{nested}</>; // ERROR TS2322 e8
export const e9: renders* (MenuItem | Bar) = <>{nested}</>;
export const e10: renders* MenuItem = <>{even}</>; // ERROR TS2322 e10
export const e11: renders* (MenuItem | Bar) = <>{even}</>;
// A type that grows as it nests is no error where no render type is expected.
type Grow<T> = T | Grow<T[]>[];
declare const grow: Grow<string>;
export const e14 = <>{grow}</>;
// A list of anything fits each list around it.
declare const loose: (renders MenuItem | any[])[];
declare const looser: any[];
export const e12: renders* MenuItem = <>{loose}</>; // ERROR TS2322 e12
export const e13: renders* MenuItem = <>{looser}</>; // ERROR TS2322 e13

// render_types/svg.js
export const f1: renders 'svg' = <svg />;
export const f2: renders? 'svg' = <svg />;
export const f3: renders* 'svg' = <svg />;
export const f4: renders 'svg' = <div />; // ERROR TS2322 f4
export const f5: renders* 'svg' = <div />; // ERROR TS2322 f5
export const f6: renders 'svg' = <Icon />;
export const f7: renders 'svg' = <Bar />; // ERROR TS2322 f7

// Functions: a component is not one, and what a function returns keeps its element's type
export const g1: typeof Foo = Bar; // ERROR TS2322|TS2719 g1
function renderFoo() { return <Foo />; }
export const g2: renders Foo = renderFoo();
export const g3: renders Bar = renderFoo(); // ERROR TS2322 g3
function Plain() { return <p />; }
export const g4: renders Foo = <Plain />; // ERROR TS2322 g4
export const g5 = <App />;

// A function component can take a render type, though it can't declare one.
export function Slot({ slot }: { slot?: renders Foo }) { return <p>{slot}</p>; }
export const g6 = <Slot slot={<Foo />} />;
export const g7 = <Slot slot={<Bar />} />; // ERROR TS2322 slot

// An element, or code that ends with one, that TypeScript reports as a whole
export const i1: renders* Foo = [<Bar />]; // ERROR TS2322 <Bar
export const i2: renders* Foo = [<Foo />, <Bar></Bar>, <Foo />]; // ERROR TS2322 <Bar
export const i3: renders* Foo = [[<Bar />]]; // ERROR TS2322 <Bar
export const i4: (renders Foo)[] = [<Submenu><Submenu /></Submenu>]; // ERROR TS2322 <Submenu
export const i5: [string, renders Foo] = ['', <svg />]; // ERROR TS2322 <svg
export const i6: renders* Foo = [<><Bar /></>]; // ERROR TS2322 <>
export const i7: renders* Foo = [@if (on) { <Bar /> }]; // ERROR TS2322 @if
export const i8: renders* Foo = [on ? <Foo /> : <Bar />]; // ERROR TS2322 on
export const i9: (renders Foo)[] = [on && <Bar />]; // ERROR TS2322 on
export const i10: (() => renders Foo)[] = [() => <Bar />]; // ERROR TS2322 <Bar
export const i11: { f: () => renders Foo } = { f: () => <Bar /> }; // ERROR TS2322 <Bar
export const i12: { a: renders Foo }[] = [{ a: <Bar /> }]; // ERROR TS2322 a
export const i13: renders* Foo = [
	<Foo />,
	// @ts-expect-error
	<Bar />,
	<Bar />, // ERROR TS2322 <Bar
];
export const i14: (renders Foo | false)[] = [
	on && ( // ERROR TS2322 on
		<Bar />
	),
	on ? ( // ERROR TS2322 on
		<Foo />
	) : (
		<Bar />
	),
	on && (<Foo />),
	on && (<Bar />), // ERROR TS2322 on
	on ? <Foo /> : ((<Bar />)), // ERROR TS2322 on
];
export const i15: renders* Foo = [on && (<><Bar /></>)]; // ERROR TS2322 on
export const i16: renders* Foo = [on && (@if (on) { <Bar /> })]; // ERROR TS2322 on
export const i17: (() => renders Foo)[] = [() => (<Bar />)]; // ERROR TS2322 (
export const i18: (renders Foo | null)[] = [(<Bar />) || null]; // ERROR TS2322 (
export const i19: { a: renders Foo | false }[] = [{ a: on && (<Bar />) }]; // ERROR TS2322 a

// A failed satisfies, which TypeScript reports on the keyword
export const j1 = <Foo /> satisfies renders Foo;
export const j2 = <Bar /> satisfies renders Foo; // ERROR TS1360 satisfies
export const j3 = [<Bar></Bar> satisfies renders Foo]; // ERROR TS1360 satisfies
export const j4 = <><Bar /></> satisfies renders Foo; // ERROR TS1360 satisfies
export const j5 = @if (on) { <Bar /> } satisfies renders Foo; // ERROR TS1360 satisfies
// @ts-expect-error
export const j6 = <Bar /> satisfies renders Foo;
`;

/**
 * A module whose own types have the names of TypeScript's, which the types a
 * component adds to its module can't depend on.
 */
export const OWN_NAMES_CASES = `import { Foo, Bar, Menu, MenuItem } from 'library';

interface Array { own: 1 }
interface ArrayLike { own: 1 }
interface Iterable { own: 1 }
interface Node { own: 1 }
interface ReadonlyArray { own: 1 }
type Exclude = 1;
type Extract = 1;
type InstanceType = 1;
type NoInfer = 1;
type Omit = 1;
type Pick = 1;
type Record = { id: string };

export type Own = [Array, ArrayLike, Iterable, Node, ReadonlyArray, Exclude, Extract, InstanceType, NoInfer, Omit, Pick];
export component Row(record: Record, ...rest: { id: string, record: 1 }) renders Foo @{ <Foo /> }
export component Rows(children: renders* Row) @{ <b>{children}</b> }
export component Generic<T extends renders Foo>(children: T) renders T { return children; }
export const a1 = <Rows><Row record={{ id: '' }} id="" /></Rows>;
export const a2 = <Rows><Bar /></Rows>; // ERROR TS2322 <Bar
export const a3 = <Menu><><MenuItem /></></Menu>;
export const a4: renders Foo = <Generic><Foo /></Generic>;
export const a5 = <Menu><><Bar /></></Menu>; // ERROR TS2322 <Bar
`;

/**
 * Elements in props and in `children`, and TSRX's directive blocks there.
 */
export const SLOT_CASES = `${IMPORTS}
export const a1 = <Page header={<Foo />} />;
export const a2 = <Page header={<Baz />} footer={<Qux on />} />;
export const a3 = <Page header={<Bar />} />; // ERROR TS2322 header
export const a4 = <Page header={<b />} />; // ERROR TS2322 header
export const a5 = <Page header={null} />; // ERROR TS2322 header
export const a6 = <Page header={<Foo />} footer={null} />;
export const a7 = <Button icon={<svg />} />;
export const a8 = <Button icon={<Icon />} />;
export const a9 = <Button icon={<Foo />} />; // ERROR TS2322 icon

export const b1 = <Menu><MenuItem /></Menu>;
export const b0 = <Submenu><Submenu /><Submenu><Submenu /></Submenu></Submenu>;
export const b01 = <Submenu><Bar /></Submenu>; // ERROR TS2322 <Bar
export const b02 = <Bar extra />; // ERROR TS2322 extra
export const b2 = <Menu><MenuItems /></Menu>;
export const b3 = <Menu><BlueMenuItem /><MenuItem /></Menu>;
export const b4 = <Menu><MenuItems /><MenuItem /><BlueMenuItem /></Menu>;
export const b5 = <Menu><Bar /></Menu>; // ERROR TS2322 <Bar
export const b6 = <Menu><MenuItem /><Bar /></Menu>; // ERROR TS2322 <Bar
export const b7 = <Menu><li /></Menu>; // ERROR TS2322 <li
export const b8 = <Menu>text</Menu>; // ERROR TS2747 text
// For text next to another child, TypeScript reports the tag with Hono's types, as
// it does in TSX.
export const b81 = <Menu><MenuItem />text</Menu>; // ERROR TS2747 text / TS2322 Menu
export const b82 = <Menu>text<MenuItem /></Menu>; // ERROR TS2747 text / TS2322 Menu
export const b83 = <Menu><MenuItem />)</Menu>; // ERROR TS2747 )< / TS2322 Menu
export const b84 = <Menu><MenuItem />a &amp; b</Menu>; // ERROR TS2747 a &amp; b / TS2322 Menu
export const b85 = <Menu><MenuItem />{/* a note */}text</Menu>; // ERROR TS2747 text / TS2322 Menu
export const b86 = [1].map(() => <Menu>text</Menu>); // ERROR TS2747 text
export const b87 = [1].map(() => <Menu><MenuItem />text</Menu>); // ERROR TS2747 text / TS2322 Menu
export const b88 = [1].map(() => <Menu>@ text</Menu>); // ERROR TS2747 @ text
export const b9 = <Menu>{[1, 2].map(() => <MenuItem />)}</Menu>;
export const b10 = <Menu>{[1, 2].map(() => <Bar />)}</Menu>; // ERROR TS2322 {
export const b11 = <Menu></Menu>;
export const b12 = <Menu>{[<MenuItem />, [<Bar />]]}</Menu>; // ERROR TS2322 <Bar
export const b13 = <Menu><MenuItem />{[<Bar />, <MenuItem />]}</Menu>; // ERROR TS2322 <Bar

function List(props: { items: (renders MenuItem)[] }) { return <ul>{props.items}</ul>; }
export const c1 = <List items={[<MenuItem />, <Bar />]} />; // ERROR TS2322 <Bar

export function Blocks({ on, xs, k }: { on: boolean; xs: string[]; k: number }) @{
	<>
		<Menu>@for (const x of xs; key x) { <MenuItem /> }<BlueMenuItem /></Menu>
		<Menu>@for (const x of xs; key x) { <Bar /> }</Menu> // ERROR TS2322 <Bar
		<Menu>@if (on) { <MenuItem /> }</Menu>
		<Menu>@if (on) { <MenuItem /> } @else { <Bar /> }</Menu> // ERROR TS2322 <Bar
		<Menu>@switch (k) { @case 1: { <MenuItem /> } @default: { <BlueMenuItem /> } }</Menu>
		<Menu>@switch (k) { @case 1: { <MenuItem /> } @default: { <Bar /> } }</Menu> // ERROR TS2322 <Bar
		<Menu>@try { <MenuItem /> } @pending { <BlueMenuItem /> } @catch (error) { <MenuItem /> }</Menu>
		<Menu>@try { <MenuItem /> } @pending { <Bar /> }</Menu> // ERROR TS2322 <Bar
		<Menu>@try { <MenuItem /> } @catch (error) { <Bar /> }</Menu> // ERROR TS2322 <Bar
		<Menu>@if (on) { <MenuItem /> }text</Menu>{/* ERROR TS2747 text / TS2322 Menu */}
		<Menu>a > b</Menu>{/* ERROR TS2747 a > b */}
		<Menu>@ a > b</Menu>{/* ERROR TS2747 @ a > b */}
	</>
}

// What is wrong in a fragment or a block is an error once, and not on the whole too.
component One(children: renders Foo) @{ <p>{children}</p> }
component Optional(children?: renders Foo) @{ <p>{children}</p> }
declare const on: boolean;
declare const xs: string[];
declare const anything: any;
export const d1 = <Optional><><Bar /></></Optional>; // ERROR TS2322 <Bar
export const d2 = <Optional><><Bar /><Foo /></></Optional>; // ERROR TS2322 <Bar
export const d3 = <Optional><><><Bar /></></></Optional>; // ERROR TS2322 <Bar
export const d4 = <Optional><>{on && <Bar />}</></Optional>; // ERROR TS2322 {on
export const d5 = <Optional>@if (on) { <><Bar /></> } @else { <Foo /> }</Optional>; // ERROR TS2322 <Bar
export const d6 = <Optional>@for (const x of xs) { <Bar /> }</Optional>; // ERROR TS2322 <Bar
export const d7 = <One><><Bar /><Foo /></></One>; // ERROR TS2322 <Bar
export component Clause(on: boolean) renders? Foo @{ <><Bar /><Foo /></> } // ERROR TS2322 <Bar
// The whole is still an error when each fits and there are too many, and an \`any\` counts too.
export const d8 = <Optional><><Foo /><Foo /></></Optional>; // ERROR TS2322 <>
export const d9 = <One><>{anything}<Foo /></></One>; // ERROR TS2322 <>
export const d10 = <One>@for (const x of xs) { <Foo /> }</One>; // ERROR TS2322 @for
export const d11 = <One><>{anything}</></One>;
// The same goes for blocks in blocks.
export const d12 = <Menu>@for (const a of xs) { @for (const b of xs) { @for (const c of xs) { @for (const d of xs) { <Bar /> } } } }</Menu>; // ERROR TS2322 <Bar
export const d13 = <Menu><>@for (const a of xs) { @for (const b of xs) { @for (const c of xs) { @for (const d of xs) { <MenuItem /> } } } }</></Menu>;
`;

/**
 * Children on their own lines, for a `children` prop that is required and one
 * that isn't: an error is on the wrong child, not on the line before it or on
 * the tag around it.
 */
export const LAYOUT_CASES = `import { Bar, MenuItem } from 'library';

component Required(children: renders* MenuItem) @{ <ul>{children}</ul> }
component Optional(children?: renders* MenuItem) @{ <ul>{children}</ul> }

export component Layouts(on: boolean, xs: string[]) @{
	<>
		<Required /> // ERROR TS2322|TS2741 Required
		<Required><MenuItem /><Bar /></Required> // ERROR TS2322 <Bar
		<Required>
			<MenuItem />
			<Bar />{/* ERROR TS2322 <Bar */}
			<p />{/* ERROR TS2322 <p */}
		</Required>
		<Required>
			<Bar />{/* ERROR TS2322 <Bar */}
		</Required>
		<Required>
			<p title="one" />{/* ERROR TS2322 <p */}
		</Required>
		<Required>
			<MenuItem />
			@if (on) {
				<Bar /> // ERROR TS2322 <Bar
			} @else {
				<p /> // ERROR TS2322 <p
			}
		</Required>
		<Optional>
			<p>text</p>{/* ERROR TS2322 <p */}
			<MenuItem />
			<Bar />{/* ERROR TS2322 <Bar */}
		</Optional>
		<Optional>
			@for (const x of xs; key x) {
				<Bar /> // ERROR TS2322 <Bar
			}
		</Optional>
		<Optional>
			@if (on) {
				<MenuItem />
			}
			<p />{/* ERROR TS2322 <p */}
		</Optional>
		<Optional>
			<>
				<Bar />{/* ERROR TS2322 <Bar */}
			</>
			<p />{/* ERROR TS2322 <p */}
		</Optional>
	</>
}

// A function in the same module can take components too.
function Panel(props: { children?: renders* MenuItem; header?: renders MenuItem }) @{
	<ul>{props.header}{props.children}</ul>
}
const Arrow = (props: { children?: renders* MenuItem }) => <ul>{props.children}</ul>;
export const c1 = <Panel><MenuItem /></Panel>;
export const c2 = <Panel><MenuItem /><MenuItem /></Panel>;
export const c3 = <Panel header={<MenuItem />}>{[<MenuItem />]}</Panel>;
export const c4 = <Arrow><MenuItem /></Arrow>;
export const c5 = <Panel header={<Bar />} />; // ERROR TS2322 header
export function Blocks({ on }: { on: boolean }) @{
	<Panel>
		@if (on) {
			<MenuItem />
		}
	</Panel>
}
// A block in an object or an array is in a fragment.
const held = { header: @if (true) { <MenuItem /> } };
const fragment = <>a</>;
export const c6: renders? MenuItem = held.header;
export const c7: renders MenuItem = held.header; // ERROR TS2322 c7
export const c8: typeof fragment = held.header;
export const c9: renders* MenuItem = [@for (const x of ['a']) { <MenuItem /> }, @if (true) { <MenuItem /> }];
// An error in the value of a \`@switch\` is reported once.
export const c10 = ['a'].map((x) => @switch (x.nope) { @case 1: { <MenuItem /> } }); // ERROR TS2339 nope
`;

/**
 * A `@ts-expect-error` between children, or before what a block renders, covers
 * the line after it, and no other. One with nothing to cover is an error itself.
 */
export const SUPPRESSED_CASES = `import { Bar, MenuItem } from 'library';
import type { Node } from './node.ts';

component Item(label: string) @{ <li>{label}</li> }
component One(children: renders MenuItem) @{ <ul>{children}</ul> }
component Optional(children?: renders MenuItem) @{ <ul>{children}</ul> }
component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }
component Any(children: unknown) @{ <ul>{children as any}</ul> }
function Plain(props: { children?: any }) @{ <ul>{props.children}</ul> }

export component Suppressed(on: boolean) @{
	<>
		<One>
			{/* @ts-expect-error */}
			<Bar />
		</One>
		<Optional>
			<>
				{/* @ts-expect-error */}
				<Bar />
			</>
		</Optional>
		<Optional>
			<>{/* ERROR TS2322 <> */}
				{/* @ts-ignore */}
				<MenuItem />
				<MenuItem />
			</>
		</Optional>
		<Menu>
			{/* @ts-expect-error */}
			<Bar />
			<MenuItem />
			<Bar />{/* ERROR TS2322 <Bar */}
			{/* @ts-ignore */}
			<p />
			<p />{/* ERROR TS2322 <p */}
		</Menu>
		<Menu>
			<MenuItem />
			{/* a note */}

			{/* @ts-expect-error */}

			<Bar />
		</Menu>
		<Menu>
			<MenuItem />
			{/* @ts-expect-error */}{/* ERROR TS2578 /* @ts-expect-error */}
			<MenuItem />
		</Menu>
		<Any>
			<Item
				label="a"
			/>
			{/* @ts-expect-error */}
			<Item label={1} />
			<Item label={1} />{/* ERROR TS2322 label */}
		</Any>
		<Plain>
			text
			{/* @ts-expect-error */}
			<Item label={1} />
			{'text'}
			{/* @ts-expect-error */}
			<Item label={1} />
		</Plain>
		<Menu>
			<>
				<MenuItem />
				{/* @ts-expect-error */}
				<MenuItem nope={1} />
			</>
		</Menu>
		<Menu>
			@if (on) {
				<Bar /> // ERROR TS2322 <Bar
			}
			{/* @ts-expect-error */}
			<Bar />
		</Menu>
		<Menu>
			@if (on) {
				// @ts-expect-error
				<Bar />
			} @else {
				<Bar /> // ERROR TS2322 <Bar
			}
			<Bar />{/* ERROR TS2322 <Bar */}
		</Menu>
		<Menu>
			{/* @ts-expect-error */}{/* ERROR TS2578 /* @ts-expect-error */}
			@if (on) {
				<Bar /> // ERROR TS2322 <Bar
			}
		</Menu>
		<Menu>
			<>
				{/* @ts-expect-error */}
				<Bar />
				<Bar />{/* ERROR TS2322 <Bar */}
			</>
			@for (const id of ['a']) {
				const title = id;
				// @ts-expect-error
				<p
					{title}
				/>
			}
		</Menu>
		<Any>
			{/* @ts-expect-error */}
			<><Item label={1} /><b /></>
			{/* @ts-expect-error */}
			@if (on) { <><Item label={1} /><b /></> } @else {
				<Item label={1} /> // ERROR TS2322 label
			}
			{/* @ts-expect-error */}
			<ul title={1}><b />
				<Item label={1} />{/* ERROR TS2322 label */}
			</ul>
		</Any>
	</>
}

export component Clause(on: boolean) renders MenuItem @{
	@if (on) {
		// @ts-expect-error
		<Bar />
	} @else {
		// @ts-expect-error // ERROR TS2578 // @ts-expect-error
		<MenuItem />
	}
}

export component Body() renders MenuItem @{
	// @ts-expect-error
	<Bar />
}

export component Code(on: boolean) @{
	<Menu>
		@if (on) {
			// @ts-expect-error
			@{ const id = 'a'; <Bar /> }
		} @else {
			// @ts-expect-error
			@{ <Bar /> }
		}
	</Menu>
}

// Each returns something other than its children.
export component Returned<T extends Node>(children: T, on: boolean) renders T {
	if (on) return <Bar />; // ERROR TS2322 <Bar
	return on ? children : (
		// @ts-expect-error
		<Bar />
	);
}
export component ReturnedElement<T extends Node>(children: T) renders T {
	return (
		// @ts-expect-error
		<Bar />
	);
}
export component ReturnedBody<T extends Node>(children: T) renders T @{
	// @ts-expect-error
	<Bar />
}
`;

/** The same in a module that declares no component. */
export const SUPPRESSED_FUNCTION_CASES = `function Item(props: { label: string }) @{ <li>{props.label}</li> }
function Plain(props: { children?: any }) @{ <ul>{props.children}</ul> }

export function Children() @{
	<>
		<Plain>
			{/* @ts-expect-error */}
			<Item label={1} />
			<Item label={1} />{/* ERROR TS2322 label */}
			{/* @ts-expect-error */}
			{Math.random() > 1 ? <Item label={1} /> : <Item label="a" />}

			<Item label={1} />{/* ERROR TS2322 label */}
		</Plain>
		<ul>
			<li />
			{/* @ts-expect-error */}{/* ERROR TS2578 /* @ts-expect-error */}
			<Item label="a" />
			<Item label={1} />{/* ERROR TS2322 label */}
		</ul>
	</>
}

export function Blocks(props: { on: boolean; id: number }) @{
	<ul>
		@if (props.on) {
			// @ts-expect-error
			<Item label={1} />
		} @else {
			{/* @ts-expect-error */}
			<Item label={1} />
		}
		@for (const id of [1, 2]) {
			const label = id;
			/* @ts-ignore */
			<Item {label} />
		} @empty {
			// @ts-expect-error // ERROR TS2578 // @ts-expect-error
			<Item label="a" />
		}
		@switch (props.id) {
			@case 1: {
				// @ts-expect-error
				<Item
					label={1}
				/>
			}
			@default: {
				<Item label={1} /> // ERROR TS2322 label
			}
		}
		@try {
			// @ts-expect-error
			<Item label={1} />
		} @catch (e) {
			// @ts-expect-error
			@if (props.nope) {
				<Item label={1} /> // ERROR TS2322 label
			}
		}
	</ul>
}

export function Code(props: { on: boolean; id: number }) @{
	<ul>
		{/* @ts-expect-error */}
		@{ const label = 1; <Item {label} /> }
		@if (props.on) {
			// @ts-expect-error
			@{ const label = 1; <Item {label} /> }
		} @else {
			{/* @ts-expect-error */}
			@{ <Item label={1} /> }
		}
		@for (const id of [1, 2]) {
			// @ts-expect-error
			@{ const label = id; <Item {label} /> }
		} @empty {
			// @ts-expect-error
			@if (props.nope) { <li /> }
		}
		@for (const id of [1, 2]) {
			// @ts-expect-error
			@if (props.nope) { <Item label="a" /> }
		}
		@switch (props.id) {
			@case 1: {
				// @ts-expect-error
				@{ const label = 1; <Item {label} /> }
			}
			@default: {
				// @ts-expect-error
				@{ @{ <Item label={1} /> } }
			}
		}
		@if (props.on) {
			// @ts-expect-error
			@{ const id: number = 'a';
				<Item label={id} /> // ERROR TS2322 label
			}
		}
	</ul>
}

export function Fragments() @{
	// @ts-expect-error
	<><Item label={1} /><b />
		<Item label={1} />{/* ERROR TS2322 label */}
	</>
}

/** A comment covers the first line of a block, and no later branch or line of it. */
export function Lines(props: { on: boolean; id: number }) @{
	<ul>
		{/* @ts-expect-error */}
		<><Item label={1} /><b /></>
		{/* @ts-expect-error */}
		<ul title={1}><b />
			<Item label={1} />{/* ERROR TS2322 label */}
		</ul>
		{/* @ts-expect-error */}
		@if (props.nope) { <b /> } @else {
			<Item label={1} /> // ERROR TS2322 label
		}
		{/* @ts-expect-error */}
		@if (props.nope) {
			<Item label={1} /> // ERROR TS2322 label
		} @else if (props.on) {
			<Item label={1} /> // ERROR TS2322 label
		}
		{/* @ts-expect-error */}
		@if (props.on) { <b /> } @else { <><Item label={1} /><b /></> }
		{/* @ts-expect-error */}
		@for (const id of props.nope) { <b /> } @empty {
			<Item label={1} /> // ERROR TS2322 label
		}
		{/* @ts-expect-error */}
		@for (const id of props.nope; index i; key id) { <b /> }
		@empty { <Item label={1} /> } // ERROR TS2322 label
		{/* @ts-expect-error */}
		@switch (props.nope) {
			@case 1: { <Item label={1} /> } // ERROR TS2322 label
			@case 2: { <b /> }
			@default: { <Item label={1} /> } // ERROR TS2322 label
		}
		{/* @ts-expect-error */}
		@try { <Item label={1} /> }
		@pending {
			<Item label={1} /> // ERROR TS2322 label
		} @catch (e) {
			<Item label={1} /> // ERROR TS2322 label
		}
	</ul>
}

export function CodeValues(props: { on: boolean }) {
	const item = (
		// @ts-expect-error
		@{ const label = 1; <Item {label} /> }
	);
	const items = {
		// @ts-expect-error
		first: @{ <Item label={1} /> },
		second: @{ <Item label={1} /> }, // ERROR TS2322 label
	};
	return props.on ? [item, items.first, items.second] : (
		// @ts-expect-error
		@{ const label = 1; <Item {label} /> }
	);
}

export function Returned(props: { on: boolean }) {
	const item = (
		// @ts-expect-error
		<Item label={1} />
	);
	return (
		// @ts-expect-error
		<Item label={item} />
	);
}
`;

/**
 * Errors in a component's type parameters. Vue's output prints them three times,
 * and each error is reported once, where the author wrote it.
 */
export const TYPE_PARAMETER_CASES = `
export component A1<
	T extends Missing1, // ERROR TS2304 Missing1
	U,
>(
	a: T,
	b: U,
) @{ <p /> }
export component A2<T extends Missing1>(a: T) @{ <p /> } // ERROR TS2304 Missing1
export component A3<T, U = Missing1>(a: T) @{ <p /> } // ERROR TS2304 Missing1
export component A4<T extends Missing1>() @{ <p /> } // ERROR TS2304 Missing1
export component A5<T extends Missing1>(children?: T) @{ <p /> } // ERROR TS2304 Missing1
component A6<T extends Missing1>(a: T, ...rest: { b: T }) @{ <p /> } // ERROR TS2304 Missing1
export function a7() {
	component A7<T extends Missing1>(a: T) @{ <p /> } // ERROR TS2304 Missing1
	return A7;
}
export default component A8<T extends Missing1>(a: T) @{ <p /> } // ERROR TS2304 Missing1

// Errors on more than a name
export component B1<T extends Map<string>>(a: T) @{ <p /> } // ERROR TS2314 Map<string>
export component B2<T extends string, U extends T['x']>(a: T, b: U) @{ <p /> } // ERROR TS2536 T['x']

// Errors in the declaration of the type parameter
export component C1<T extends T>(a: T) @{ <p /> } // ERROR TS2313 T>
export component C2<T, T>(a: T) @{ <p /> } // ERROR TS2300 T>
export component C3<T = string, U>(a: T, b: U) @{ <p /> } // ERROR TS2706 U>

// What only Vue's copies can't have
export component D1<const T extends string>(a: T) @{ <p /> }
export component D2<T>(...rest: T) @{ <p /> }

// Type parameters the props use through another one, or not at all
export component E1<T extends U[], U extends V, V>(a: T) @{ <p /> }
export component E2<T, U>(a: T) @{ <p title={String(a as unknown as U)} /> }
export const e1 = <E1<string[], string, string> a={['']} />;
export const e2 = <E1<string[], string, string> a={[1]} />; // ERROR TS2322 1
export const e3 = <E2<string, number> a="" />;
export const e4 = <E2<string, number> a={1} />; // ERROR TS2322 a
`;

/**
 * Comments in the middle of a statement. Each covers the line after it, and the
 * lines around that one report their errors, as in `.tsx`.
 */
export const SUPPRESSED_LINE_CASES = `import { Bar, Foo } from 'library';

declare const n: number;
declare function join(...parts: string[]): { a(x: string): { b(x: string): string } };
function Item(props: { label: string; title?: string; id?: string }) @{ <li>{props.label}</li> }

// The value before a satisfies or an as
export const a1 =
	// @ts-expect-error
	<Bar /> satisfies renders Foo;
export const a2 = (
	// @ts-expect-error
	<Bar></Bar> satisfies renders Foo
);
export const a3 = [
	// @ts-expect-error
	<Bar /> satisfies renders Foo,
	n satisfies string, // ERROR TS1360 satisfies
];
export const a4 =
	// @ts-expect-error
	n satisfies string;
export const a5 =
	// @ts-expect-error
	n as string;
export function a6() {
	return (
		/* @ts-expect-error */
		n satisfies string
	);
}

// Other operands, and the members after a line break
export const b1 = n
	// @ts-expect-error
	+ n.b1
	+ n.b2; // ERROR TS2339 b2
export const b2 = n > 1
	// @ts-expect-error
	? n.b1
	: n.b2; // ERROR TS2339 b2
export const b3 = join()
	.a('')
	// @ts-expect-error
	.b(1)
	.b3; // ERROR TS2339 b3
export const b4 = \`\${
	// @ts-expect-error
	n.b1
} \${n.b2}\`; // ERROR TS2339 b2

// Arguments, items and properties
export const c1 = join(
	n.c0, // ERROR TS2339 c0
	// @ts-expect-error
	1,
	n.c1, // ERROR TS2339 c1
);
export const c2 = [
	// @ts-expect-error
	n.c1, n.c2,
	n.c3, // ERROR TS2339 c3
];
export const c3 = {
	a:
		// @ts-expect-error
		n.c1,
	b: n.c2, // ERROR TS2339 c2
	// @ts-expect-error
	...n.c3,
};
export const c4 = async () =>
	// @ts-expect-error
	await n.c1;

// Several members on the line
export const c5 = {
	// @ts-expect-error
	a: n.c1, b: n.c2,
	c: n.c3, // ERROR TS2339 c3
};
export type C6 = {
	// @ts-expect-error
	a: Missing1; b: Missing2 };
export const c7 = 1,
	// @ts-expect-error
	c8 = n.c1, c9 = n.c2,
	c10 = n.c3; // ERROR TS2339 c3
export const c11 = {
	// @ts-expect-error
	a: [n.c1,
		// @ts-expect-error
		n.c2], b: n.c3,
	c: n.c4, // ERROR TS2339 c4
};
export class C12 {
	// @ts-expect-error
	a?: [Missing1,
		// @ts-expect-error
		Missing2]; b?: Missing3;
	c?: Missing4; // ERROR TS2304 Missing4
}

// Types and parameters
export type D1 =
	// @ts-expect-error
	| Missing1
	| Missing2; // ERROR TS2304 Missing2
export function d2(
	a: Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
	b: Missing2,
	c: Missing3, // ERROR TS2304 Missing3
) {}
export interface D3
	// @ts-expect-error
	extends Missing1 {
	a: Missing2; // ERROR TS2304 Missing2
}
export component D4(
	a: Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
	b: Missing2,
	// @ts-expect-error
	c: Missing3,
	d: Missing4, // ERROR TS2304 Missing4
	// @ts-expect-error // ERROR TS2578
	e: string,
) @{
	<p />
}
export component D5(
	a: Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
	b as { x }: Missing2,
	// @ts-expect-error
	...rest: Missing3
) @{
	<p />
}
export component D6(
	a: Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
	b: Missing2,
	// @ts-expect-error
	...{ x }: Missing3
) @{
	<p />
}
export component D7(
	// @ts-expect-error
	...{ x }: Missing1
) @{
	<p />
}
export component D8(
	a: Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
	b: Missing2, ...rest: Missing3
) @{
	<p />
}
export component D9(
	a: string,
	// @ts-expect-error // ERROR TS2578
	...rest:
		Missing1 // ERROR TS2304 Missing1
) @{
	<p />
}
export component D10<
	// @ts-expect-error
	T extends Missing1,
	U extends Missing2, // ERROR TS2304 Missing2
	// @ts-expect-error
	V = Missing3,
	// @ts-expect-error // ERROR TS2578
	W = string,
>(
	a: T,
	b: U,
) @{
	<p />
}

// Attributes, values and the heads of blocks
export const e1 = <Item
	label="a"
	// @ts-expect-error
	title={1}
	id={2} // ERROR TS2322 id
/>;
export const e2 = <Item
	label={
		// @ts-expect-error
		n.e1
	}
	id={n.e2} // ERROR TS2339 e2
/>;
export function E3(props: { on: boolean; xs: string[] }) @{
	<ul>
		{
			// @ts-expect-error
			n.e1
		}
		@if (
			// @ts-expect-error
			n.e2
		) {
			<li title={n.e3} /> // ERROR TS2339 e3
		}
		@for (const x of
			// @ts-expect-error
			n.e4 as unknown as string[]
		) {
			<li title={n.e5} /> // ERROR TS2339 e5
		}
		@switch (props.on) {
			// @ts-expect-error
			@case n.e6: { <li /> }
			@default: { <li title={n.e7} /> } // ERROR TS2339 e7
		}
	</ul>
}
export function E4(props: { on: string; xs: { id: string }[] }) @{
	<ul>
		@switch (props.on) {
			// @ts-expect-error
			@case n.e1: {
				// @ts-expect-error
				<li title={n.e2} />
			}
			// @ts-expect-error
			@case n.e3: {
				const title = n.e4; // ERROR TS2339 e4
				// @ts-expect-error
				<li title={n.e5} />
			}
		}
		@for (const { nope } // ERROR TS2339 nope
			// @ts-expect-error
			of n.e6 as unknown as typeof props.xs) {
			<li title={nope} />
		}
		@for (const x of props.xs;
			// @ts-expect-error // ERROR TS2578
			index i;
			key n.e7) { // ERROR TS2339 e7
			<li />
		}
	</ul>
}

export function E5() @{
	// @ts-expect-error // ERROR TS2578
	const Inner = (props: { a?: string }) => (
		<li title={props.b} /> // ERROR TS2339 b
	);
	<Inner />
}

// Statements in the middle of others
export function f1(k: string) {
	if (
		// @ts-expect-error
		n.f1 &&
		n.f2 // ERROR TS2339 f2
	) return 1;
	for (const x of
		// @ts-expect-error
		n
	) return x;
	throw (
		// @ts-expect-error
		n.f3
	);
}
`;

/**
 * Errors on a type of more than one token, and in a list of type parameters or
 * type arguments. The output writes a list on one line, however the author
 * wrote it, and each error starts where the type does in the source.
 */
export const COMPOUND_TYPE_CASES = `
export function a1<
	A extends string,
	B extends string,
	C extends string,
	D extends string,
	E extends string,
	F extends string,
	G extends string,
	H extends string,
	U extends A['x'], // ERROR TS2536 A['x']
	W extends A['x'][], // ERROR TS2536 A['x']
	X extends A['x'] | number, // ERROR TS2536 A['x']
	Y extends { a: A['x'] }, // ERROR TS2536 A['x']
	Z = A['x'], // ERROR TS2536 A['x']
>(a: A, b: U) {}
export type A2<A extends string> = A['x']; // ERROR TS2536 A['x']

// Every place a list can be in
export type B1<
	A extends string,
	B extends A['x'], // ERROR TS2536 A['x']
> = B;
export interface B2<
	A extends string,
	B extends A['x'], // ERROR TS2536 A['x']
> {
	method<
		C extends A['x'], // ERROR TS2536 A['x']
	>(c: C): void;
	a: <
		C extends A['x'], // ERROR TS2536 A['x']
	>(c: C) => void;
}
export class B3<
	A extends string,
	B extends A['x'], // ERROR TS2536 A['x']
> {
	b?: B;
	method<
		C extends A['x'], // ERROR TS2536 A['x']
	>(c: C) {}
}
export const b4 = <
	A extends string,
	B extends A['x'], // ERROR TS2536 A['x']
>(a: A, b: B) => {};
type Two<A extends string, B extends string> = [A, B];
export type B5 = Two<
	string,
	string[] // ERROR TS2344 string[]
>;
export type B6 = Two<
	string[], // ERROR TS2344 string[]
	string
>;
declare function two<A extends string, B extends string>(): void;
two<
	string,
	[string] // ERROR TS2344 [string]
>();
two<
	string, // ERROR TS2558 string
	string,
	string[]
>();
declare class Base<A extends string, B extends string> {}
export class B7 extends Base<
	string,
	{ a: string } // ERROR TS2344 {
> {}

// Every type, in a list and out of one
export type C1<
	A = keyof string['x'], // ERROR TS2339 'x'
	B = (typeof missing1)[], // ERROR TS2304 missing1
	C = [a: string, ...b: string], // ERROR TS2574 ...b
	D = { [K in string[]]: K }, // ERROR TS2322 string[]
	E = Two<string, string | number>, // ERROR TS2344 string | number
	F = Two<string, 'a' & 1 | (() => void)>, // ERROR TS2344 'a' & 1
	G = Two<string, new () => string>, // ERROR TS2344 new
	H = Two<string, -1>, // ERROR TS2344 -1
	I = Two<string, A extends string ? 1 : 2>, // ERROR TS2344 A extends
	J = Two<string>, // ERROR TS2314 Two<string>
> = [A, B, C, D, E, F, G, H, I, J];
export let c2: [a: string, ...b: string]; // ERROR TS2574 ...b
export let c3: { [K in string[]]: K }; // ERROR TS2322 string[]
export let c4: Two<string>; // ERROR TS2314 Two<string>
export let c5: Two<string, -1>; // ERROR TS2344 -1
export component C6<A extends string>(
	a: A['x'], // ERROR TS2536 A['x']
	b: { c: A['x'] }, // ERROR TS2536 A['x']
	...rest: { d: Two<string> } // ERROR TS2314 Two<string>
) @{
	<p />
}
export const c7 = <C6<
	string[] // ERROR TS2344 string[]
> a="" b={{ c: '' }} d={['', '']} />;

// Members in a list
export type D1<
	A = { b() }, // ERROR TS7010 b
	B = { (): string; () }, // ERROR TS7020 ()
	C = { new () }, // ERROR TS7013 new
	D = { e(a: string, ...b: string): void }, // ERROR TS2370 ...b
> = [A, B, C, D];
`;

/**
 * A directive above a component covers its first line, whatever has the error
 * there, and no other line. Vue's output has the props' type twice.
 */
export const SUPPRESSED_COMPONENT_CASES = `import { Bar, Foo } from 'library';

declare const n: number;

// An error in the type parameters
// @ts-expect-error
export component A1<T extends Missing1>(a: T) @{ <p /> }
// @ts-expect-error
export component A2<T, U = Missing1>(a: T, b: U) @{ <p /> }
// @ts-expect-error
export component A3<T extends string>(a: T, b: Missing1) @{ <p /> }
// @ts-expect-error
export component A4<T extends Missing1>(a: T, b: Missing2) @{ <p title={n.a4} /> }
// @ts-expect-error
export component A5<const T extends Map<string>>(...rest: T) @{ <p /> }
// @ts-expect-error
export component A6<T extends Missing1>(children: T) @{ <p>{n}</p> }

// An error in the props
// @ts-expect-error
export component B1(a: Missing1) @{ <p /> }
// @ts-expect-error
export component B2(a: string = 1) @{ <p /> }
// @ts-expect-error
export component B3(a as { x }: Missing1) @{ <p /> }
// @ts-expect-error
export component B4(a: string, ...rest: Missing1) @{ <p /> }
// @ts-ignore
export component B5(a: Map<string>, b?: string['x']) @{ <p /> }

// An error in the body or in what it returns
// @ts-expect-error
export component C1(a: string) @{ <p title={n.c1} /> }
// @ts-expect-error
export component C2(a: string) renders Foo @{ <Bar /> }
// @ts-expect-error
export component C3(a: string) { return <p title={n.c3} />; }

// @ts-expect-error
export component C4(a: string) { }
// @ts-expect-error
export component C5(
	a: string,
) {
	if (a) return <p />;
}

// Components that aren't exported by name
// @ts-expect-error
component D1<T extends Missing1>(a: T) @{ <p /> }
export function d2() {
	// @ts-expect-error
	component D2<T extends Missing1>(a: T) @{ <p /> }
	return [D1, D2];
}
// @ts-expect-error
export default component D3<T extends Missing1>(a: T) @{ <p /> }

// Nothing to cover, and errors on other lines
// @ts-expect-error // ERROR TS2578
export component E1(a: string) @{ <p /> }
export component E2(a: Missing1) @{ <p /> } // ERROR TS2304 Missing1
// @ts-expect-error // ERROR TS2578
export component E3<T extends string>(a: T, ...rest: { b: T }) @{ <p /> }
export component E4<T extends Missing1>(a: T) @{ <p /> } // ERROR TS2304 Missing1
// @ts-expect-error
export component E5<T extends Missing1>(
	a: T,
	b: Missing2, // ERROR TS2304 Missing2
) @{
	<p title={n.e5} /> // ERROR TS2339 e5
}
// @ts-expect-error // ERROR TS2578
export component E6(
	a: Missing1, // ERROR TS2304 Missing1
) @{
	<p />
}
// @ts-expect-error
export component E7(a: Missing1,
	// @ts-expect-error
	b: Missing2,
	c: Missing3, // ERROR TS2304 Missing3
) @{
	// @ts-expect-error
	<p title={n.e7} />
}
// @ts-expect-error
export component E8(a: Missing1) @{
	const b = n.e8; // ERROR TS2339 e8
	<p title={b} />
}
export component E9<
	T extends Missing1, // ERROR TS2304 Missing1
	// @ts-expect-error
>(a: Missing2) @{
	<p />
}

// The props keep their types
export const f1 = <A3 a="" b={1} />;
export const f2 = <A3 a={1} b={1} />; // ERROR TS2322 a
export const f3 = <E1 a={1} />; // ERROR TS2322 a
`;

/** Components declared in a function, which have no declaration of their own to merge with. */
export const NESTED_CASES = `import { Bar, MenuItem } from 'library';

export function create() {
	component Inner() renders MenuItem @{ <MenuItem /> }
	component Other() @{ <p /> }
	component Menu(children: renders* MenuItem) @{ <ul>{children}</ul> }
	component Only(children: renders Inner) @{ <ul>{children}</ul> }
	const n1 = <Menu><Inner /></Menu>;
	const n2 = <Only><Inner /></Only>;
	const n3 = <Menu><Other /></Menu>; // ERROR TS2322 <Other
	const n4 = <Only><MenuItem /></Only>; // ERROR TS2322 <MenuItem
	const n5: renders MenuItem = <Inner />;
	const n6: renders Inner = <Bar />; // ERROR TS2322 n6
	return { Inner, Other, elements: [n1, n2, n3, n4, n5, n6] };
}

const { Inner, Other } = create();
export const o1: renders MenuItem = <Inner />;
export const o2: renders MenuItem = <Other />; // ERROR TS2322 o2
`;

/**
 * A module without `component` or `renders`. It has an import, which can ask for
 * a render type, so what its fragments and blocks render is worked out too. That
 * can't change their type, or the errors in them.
 */
export const PLAIN_CASES = `import type { Node } from './node.ts';

function Title(props: { text: string }) @{ <h1>{props.text}</h1> }
declare const on: boolean;
declare const kind: number;
declare const xs: string[];
declare const anything: any;

// A fragment of an \`any\` is still an element.
export const a1: number = <>{anything}</>; // ERROR TS2322 a1
export const a2: number = @if (on) { <>{anything}</> }; // ERROR TS2322 a2
export const a3 = <Title text={<>{anything.name}</>} />; // ERROR TS2322 text
export const a4: Node = <>{anything}</>;

// A block in an object, an array or a class is in a fragment, so it is never null or a list.
const fragment = <>a</>;
type Fragment = typeof fragment;
const held = { a: @if (on) { <p /> }, b: @switch (kind) { @case 1: { <p /> } }, c: @for (const x of xs) { <p /> } };
export const b1: { a: Fragment, b: Fragment, c: Fragment } = held;
export const b2: Fragment[] = [@if (on) { <p /> }, @switch (kind) { @case 1: { <p /> } }, @for (const x of xs) { <p /> }];
export const b3: Fragment = on ? @if (on) { <p /> } : <i />;
export class Held { block = @if (on) { <p /> }; read(): Fragment { return this.block; } }

// An error in a callback is reported once, where it is.
export function List(props: { rows: { id: string }[] }) @{
	<ul>
		{props.rows.map((row) => (
			<>{row.nope}</> // ERROR TS2339 nope
		))}
		{props.rows.map((row) => (
			@switch (row.nope) { @case 1: { <li /> } } // ERROR TS2339 nope
		))}
		{props.rows.map((row) => (
			// @ts-expect-error
			@switch (row.nope) { @case 1: { <li /> } }
		))}
		{props.rows.map((row) => (
			// @ts-expect-error
			<>{row.nope}</>
		))}
		{props.rows.map((row) => {
			const id: number = row.id; // ERROR TS2322 id
			return @if (row.id) { <>{row.nope}</> } @else { <Title text="" /> }; // ERROR TS2339 nope
		})}
	</ul>
}
`;

/**
 * A file with no `import` or `export`. Classic TypeScript crashes on the helper
 * types' imports when it takes such a file for a script.
 */
export const NO_EXPORT_CASES = `component MenuItem(label: string) @{ <li>{label}</li> }
component DangerItem() renders MenuItem @{ <MenuItem label="Delete" /> }
component Broken() renders MenuItem @{ <p /> } // ERROR TS2322 <p
`;

/**
 * A component's own promise, and what its body may return.
 */
export const CLAUSE_CASES = `${IMPORTS}
export component Good(kind: number) renders Foo @{
	@if (kind > 2) {
		<Foo />
	} @else {
		@switch (kind) {
			@case 1: { <Baz /> }
			@default: {
				@try { <Foo /> } @pending { <Baz /> } @catch (error) { <Foo /> }
			}
		}
	}
}
export component Str() renders Foo @{ <Bar /> } // ERROR TS2322 <Bar
export component Host() renders Foo @{ <b /> } // ERROR TS2322 <b
export component Hold(on: boolean) renders Foo {
	if (on) return null; // ERROR TS2322 return
	return <Foo />;
}
export component Branch(on: boolean) renders Foo @{
	@if (on) { <Foo /> } @else { <Bar /> } // ERROR TS2322 <Bar
}
export component Missing(on: boolean) renders MenuItem @{
	@if (on) { <MenuItem /> } // ERROR TS2322 @if
}
export component Allowed(on: boolean) renders? MenuItem @{
	@if (on) { <MenuItem /> }
}
export component Rows(xs: string[]) renders* MenuItem @{
	@for (const x of xs; key x) { <MenuItem /> }
}
export component OneRow(xs: string[]) renders MenuItem @{
	@for (const x of xs; key x) { <MenuItem /> } // ERROR TS2322 @for
}
export component Pending() renders Foo @{
	@try { <Foo /> } @pending { <Bar /> } // ERROR TS2322 <Bar
}
export component Conditional(on: boolean) renders (Foo | Bar) {
	return on ? <Foo /> : <Bar />;
}
export component WrongArm(on: boolean) renders Foo {
	return on ? <Foo /> : <Bar />; // ERROR TS2322 <Bar
}
// Where undefined isn't a value the clause takes, the type-only output asserts each arm.
export component RightArms(on: boolean, foo: renders Foo) renders? Foo { return on ? <Foo /> : foo; }
export component FirstArm(on: boolean) renders? Foo {
	return on ? <Bar /> : null; // ERROR TS2322 <Bar
}
export component SecondArm(on: boolean) renders? Foo {
	return on ? null : <Bar />; // ERROR TS2322 <Bar
}
export component ListArm(on: boolean) renders* Foo {
	return on ? <Foo /> : [<Bar />]; // ERROR TS2322 [
}
export component ValueArm(on: boolean, bar: renders Bar) renders? Foo {
	return on ? <Foo /> : bar; // ERROR TS2322 bar
}
export component NestedArm(on: boolean, bar: renders Bar) renders? Foo {
	return on ? null : (on ? <Foo /> : bar); // ERROR TS2322 bar
}
export component AnyArm(on: boolean) {
	return on ? null : Symbol(); // ERROR TS2322 Symbol
}
export component SuppressedArm(on: boolean) renders? Foo {
	return on
		? <Foo />
		// @ts-expect-error
		: <Bar />;
}
export component Passed(header: renders Foo) renders Foo { return header; }
export component Local() renders Foo { const kept = <Baz />; return kept; }
export component Wrapped() renders Foo @{ <><Baz /></> }

// With no promise, a block can be all that a component renders.
export component BlockIf(on: boolean) @{ @if (on) { <p /> } }
export component BlockElse(on: boolean) @{
	@if (on) { const label = 'a'; <p title={label} /> } @else { <Foo /> }
}
export component BlockFor(xs: string[]) @{
	@for (const x of xs; key x) { <p /> } @empty { <b /> }
}
export component BlockSwitch(kind: number) @{
	@switch (kind) {
		@case 1: { <p /> }
		@default: { <b /> }
	}
}
export component BlockTry() @{ @try { <p /> } @pending { <b /> } @catch (error) { <i /> } }
export component BlockCode() @{ @{ const label = 'a'; <p title={label} /> } }
export component BlockReturned(on: boolean, xs: string[]) {
	if (!on) return @for (const x of xs; key x) { <p /> };
	return @if (on) { <p /> };
}
export component BlockArm(on: boolean) { return on ? @if (on) { <p /> } : null; }
export component BlockWrong(on: boolean) @{
	@if (on) { <Props label={1} range={{ min: 1, max: 2 }} /> } // ERROR TS2322 label
}
export component BlockNoReturn(on: boolean) { // ERROR TS2366 BlockNoReturn
	if (on) return @if (on) { <p /> };
}

// render_types/renders_maybe.js: MightRenderMenuItem
export component Might(on: boolean) renders? MenuItem { return on ? null : <MenuItem />; }

// component_syntax/annotation.js, call.js, nominal.js and signature.js
Foo(); // ERROR TS2684|TS2348 Foo
Poly({ foo: 1, bar: [1] }); // ERROR TS2684|TS2348 Poly
export component Unsupported() { return Symbol(); } // ERROR TS2322 return
export const p1 = <Poly foo={1} bar={[2]} />;
export const p2 = <Poly foo={'a'} bar={['a']} />;
export const p3 = <Poly foo={1} bar={['a']} />; // ERROR TS2322 'a'
export const p4 = <Props label="a" range={{ min: 1, max: 2 }} aria-label="x" id="y" />;
export const p5 = <Props label={1} range={{ min: 1, max: 2 }} />; // ERROR TS2322 label
export const p6 = <Props range={{ min: 1, max: 2 }} />; // ERROR TS2741|TS2322 Props
export const p7 = <Props label="a" size="x" range={{ min: 1, max: 2 }} />; // ERROR TS2322 size
export component Tree(depth: number) @{ <ul><Tree depth={depth - 1} /></ul> }

// component_syntax/exhaust.js
export component NoReturn() { } // ERROR TS2355 NoReturn
export component ClauseNoReturn() renders Foo { } // ERROR TS2355 ClauseNoReturn
export component ClauseHalf(on: boolean) renders (Foo | Bar) { // ERROR TS2366 ClauseHalf
	if (on) return <Foo />;
}
export component MaybeNoReturn() renders? 'svg' { } // ERROR TS2355 MaybeNoReturn
export component MaybeHalf(on: boolean) renders? Foo { // ERROR TS2366 MaybeHalf
	if (on) return null;
}
export component ListNoReturn() renders* Foo { } // ERROR TS2355 ListNoReturn
export component ListHalf(on: boolean) renders* Foo { // ERROR TS2366 ListHalf
	if (on) return [<Foo />];
}
export component PassNoReturn<T extends renders? Foo>(children: T) renders T { } // ERROR TS2355 T
export component PassMaybe<T extends renders? Foo>(children: T) renders? T { } // ERROR TS2355 T
export component PassHalf<T extends renders? Foo>(children: T, on: boolean) renders? T { // ERROR TS2366 T
	if (on) return children;
}
// @ts-expect-error
export component Unreturned() renders Foo { }
export component Throws() { throw new Error(); }
export component HalfThrows(on: boolean) { // ERROR TS2355 HalfThrows
	if (on) {
		throw new Error();
	} else {
	}
}
export component NotExhaustive(kind: 'foo' | 'bar') { // ERROR TS2366 NotExhaustive
	switch (kind) {
		case 'foo':
			return <Foo />;
	}
}
export component Exhaustive(kind: 'foo' | 'bar') {
	switch (kind) {
		case 'foo':
			return <Foo />;
		case 'bar':
			return <Foo />;
	}
}
export component Breaks(kind: number, on: boolean) { // ERROR TS2366 Breaks
	switch (kind) {
		default:
			if (on) break;
			return <Foo />;
	}
}

// render_types/validation: only a component can be an operand
function Plain() { return <p />; }
export type V1 = renders Plain; // ERROR TS2344 Plain
type Alias = string;
export type V2 = renders Alias; // ERROR TS2693 Alias
export type V3 = renders MissingName; // ERROR TS2304 MissingName

// A type parameter is the type of an element, so what a component returns bounds it.
export type V4<T extends Node> = renders T;
export type V5<T> = renders T; // ERROR TS2344 T
export type V6<T> = renders? T; // ERROR TS2344 T
export type V7<T extends unknown> = renders T; // ERROR TS2344 T
export type V8<T extends typeof Foo> = renders T; // ERROR TS2344 T
export type V9<T extends string> = renders T;
export type V10<T extends null> = renders? T;
export type V11<T extends renders Foo> = renders T;
export type V12<T extends renders* Foo> = renders T;
export type V13<T extends Node, U extends Node> = renders (T | U);
export type V14<T extends Node, U> = renders (T | U); // ERROR TS2344 T
export type V15<T> = T extends (infer U)[] ? renders U : never; // ERROR TS2344 U
export type V16<T> = T extends (infer U extends Node)[] ? renders U : never;
export type V17<T extends string> = { [K in T]: renders K };
type NoArray<T> = T extends (infer Foo)[] ? Foo : renders Foo;
export const v1: NoArray<1> = <Baz />;
export const v2: NoArray<1> = <Bar />; // ERROR TS2322 v2

// A clause needs the same bound: each of these is an error in Flow too.
export component W1<T>(children: T) renders T { return children; } // ERROR TS2344 T {
export component W2<T>(children?: T) renders? T { return children; } // ERROR TS2344 T {
export component W3<T extends unknown>(children: T) renders T @{ <>{children}</> } // ERROR TS2344 T @
export component W4<T extends typeof Foo>(children: T) renders T { return children; } // ERROR TS2344 T {
export component W5<T, U extends T>(children: U) renders U { return children; } // ERROR TS2344 U {
export function outer<T>() {
	component W6(children: T) renders T { return children; } // ERROR TS2344 T {
	component W7(children?: T) renders? T { return children; } // ERROR TS2344 T {
	return [W6, W7];
}
export component W8<T extends string>(children: T) renders T { return children; }
export component W9<T extends null>(children: T) renders? T { return children; }
export component W10<T extends renders* Foo>(children: T) renders T { return children; }
export component W11<T extends Node = Node>(children: T) renders T @{ <>{children}</> }
export component W12<T extends Node, U extends T>(children: U) renders U { return children; }
export function bounded<T extends Node>() {
	component W13(children: T) renders T { return children; }
	return W13;
}
// A component that doesn't always return is reported at the clause.
export component W15<T extends Node>(children: T) renders T { } // ERROR TS2355 T {
export component W16<T extends Node>(children: T, on: boolean) renders T { // ERROR TS2366 T {
	if (on) { return children; }
}
export default component W14<T>(children: T) renders T { return children; } // ERROR TS2344 T {
`;

/**
 * `renders T`, where `T` is the type of `children`, and elsewhere.
 */
export const GENERIC_LIBRARY = `import type { Node } from './node.ts';
import { Foo } from './library.tsrx';

export component Box<T extends Node>(children: T) renders T @{ <>{children}</> }
export component Outer<T extends Node>(children: T) renders T { return <Box>{children}</Box>; }
export component Optional<T extends Node>(children?: T) renders? T @{ <>{children}</> }

export type One<T extends Node> = renders T;
export type Maybe<T extends Node> = renders? T;
export type Either<T extends Node, U extends Node> = renders (T | U);
export type Item<T> = T extends (infer U extends Node)[] ? renders U : never;
export type Slots<T extends string> = { [K in T]: renders K };
export interface Layout<T extends Node> { header: renders T; footer(value: renders? T): void }
export component Frame<T extends Node>(header: renders T, footer?: renders? T) @{ <h1>{header}{footer}</h1> }
export component FooFrame<T extends renders Foo>(header: renders T) @{ <h1>{header}</h1> }
export function list<T extends Node>(item: renders T): T[] { return [item as T]; }
`;

export const GENERIC_CASES = `${IMPORTS}
import { Box, Outer, Optional, Frame, FooFrame, list } from 'generic';
import type { One, Maybe, Either, Item, Slots, Layout } from 'generic';

// render_types/poly.js and render_types/generic_provider.js
export const a1: renders Foo = <Box><Foo /></Box>;
export const a2: renders Foo = <Box><Baz /></Box>;
export const a3: renders Foo = <Box><Bar /></Box>; // ERROR TS2322 a3
export const a4: renders Foo = <Outer><Baz /></Outer>;
export const a5: renders Foo = <Outer><Bar /></Outer>; // ERROR TS2322 a5
export const a6: renders Foo = <Box><Outer><Box><Foo /></Box></Outer></Box>;
export const a7: renders Foo = <Box><Foo /><Foo /></Box>; // ERROR TS2322 a7
export const a8 = <Page header={<Box><Foo /></Box>} />;
export const a9 = <Page header={<Box><Bar /></Box>} />; // ERROR TS2322 header
export const a10 = <Menu><Box><MenuItem /><MenuItem /><BlueMenuItem /></Box></Menu>;
export const a11 = <Menu><Box><MenuItem /><Bar /></Box></Menu>; // ERROR TS2322 <Box
export const a12 = <Menu><Box>{[1, 2].map(() => <MenuItem />)}</Box></Menu>;

// render_types/poly_component_type.js
export const b1: renders? Foo = <Optional />;
export const b2: renders? Bar = <Optional />;
export const b3: renders? Foo = <Optional><Foo /></Optional>;
export const b4: renders? Bar = <Optional><Foo /></Optional>; // ERROR TS2322 b4
export const b5: renders Foo = <Optional><Foo /></Optional>; // ERROR TS2322 b5
export const b6: renders* Bar = <Optional><Foo /></Optional>; // ERROR TS2322 b6

export component Through() renders Foo { return <Outer><Foo /></Outer>; }
export component Broken() renders Foo { return <Outer><Bar /></Outer>; } // ERROR TS2322 return

// render_types/generic_provider.js: the body has to render the children.
export component Good1<T extends Node>(children: T) renders T { return children; }
export component Good2<T extends Node>(children: T) renders T { return <Box><>{children}</></Box>; }
export component Good3<T extends Node>('children' as kids: T, on: boolean) renders T @{ @if (on) { <>{kids}</> } @else { <Box>{kids}</Box> } }
export component Good4<T extends Node>(children?: T) renders? T @{ @if (children) { <Box>{children}</Box> } }
export component Good5<T extends Node>(children: T, on: boolean) renders? T { if (!on) return null; return <Outer>{children}</Outer>; }
export component Good6<T extends Node>(children: T) renders T { const kids = children; return <>{kids}</>; }
export component Bad1<T extends Node>(children: T) renders T { return <b>{children}</b>; } // ERROR TS2322 <b
export component Bad2<T extends Node>(children: T) renders T @{ <Foo /> } // ERROR TS2322 <Foo
export component Bad3<T extends Node>(children: T) renders T { return null; } // ERROR TS2322 return
export component Bad4<T extends Node>(children: T, on: boolean) renders T @{
	@if (on) { <>{children}</> } @else { <Bar /> } // ERROR TS2322 <Bar
}
export component Bad5<T extends Node>(children: T) renders T { return <Box><Foo /></Box>; } // ERROR TS2322 <Box
export component Bad6<T extends Node>(children?: T) renders T { return <>{children}</>; } // ERROR TS2322 {
export component Bad7<T extends Node>(children: T) renders T { return 'text'; } // ERROR TS2322 return
export component Bad8<T extends Node>(children: T) renders T { return <>text</>; } // ERROR TS2322 text

export const c1: renders Foo = <Good3 on><Foo /></Good3>;
export const c2: renders Foo = <Good5 on><Foo /></Good5>; // ERROR TS2322 c2
export const c3: renders? Foo = <Good5 on><Foo /></Good5>;
export const c4: renders Box = <Box><Foo /></Box>;

// Outside a clause, T is the type of an element too. Flow 0.353 gives each result.
declare const on: boolean;
declare const foos: (renders Foo)[];
declare const bars: (renders Bar)[];
export const d1: One<renders Foo> = <Foo />;
export const d2: One<renders Foo> = <Baz />;
export const d3: One<renders Foo> = <Bar />; // ERROR TS2322 d3
export const d4: One<renders Foo> = <p />; // ERROR TS2322 d4
export const d5: One<renders Foo> = null; // ERROR TS2322 d5
export const d6: One<renders Foo> = foos; // ERROR TS2322 d6
export const d7: One<renders? Foo> = <Foo />;
export const d8: One<renders? Foo> = null;
export const d9: One<renders? Foo> = <Bar />; // ERROR TS2322 d9
export const d10: One<renders* Foo> = foos;
export const d11: One<renders* Foo> = bars; // ERROR TS2322 d11
export const d12: One<renders Foo | renders Bar> = <Bar />;
export const d13: One<renders Foo | renders Bar> = <p />; // ERROR TS2322 d13
export const d14: One<One<renders Foo>> = <Baz />;
export const d15: One<One<renders Foo>> = <Bar />; // ERROR TS2322 d15
export const d16: One<any> = <Bar />;

// An element's type can be any of the target's.
export const e1: One<Node> = <p />;
export const e2: One<Node> = <Foo />;
export const e3: One<string> = 'a';
export const e4: One<string> = 1; // ERROR TS2322 e4
export const e5: One<string> = <Foo />; // ERROR TS2322 e5
export const e6: One<string | renders Foo> = 'a';
export const e7: One<string | renders Foo> = <Bar />; // ERROR TS2322 e7
export const e8: One<null> = null;
export const e9: One<null> = <Foo />; // ERROR TS2322 e9
export const e10: One<renders 'svg'> = <Icon />;
export const e11: One<renders 'svg'> = <Bar />; // ERROR TS2322 e11
export const e12: One<'svg'> = 'svg';
export const e13: One<'svg'> = <Icon />; // ERROR TS2322 e13

export const f1: Maybe<renders Foo> = <Baz />;
export const f2: Maybe<renders Foo> = null;
export const f3: Maybe<renders Foo> = undefined;
export const f4: Maybe<renders Foo> = <Bar />; // ERROR TS2322 f4
export const f5: Maybe<renders Foo> = foos; // ERROR TS2322 f5
export const f6: Either<renders Foo, renders Bar> = <Baz />;
export const f7: Either<renders Foo, renders Bar> = <p />; // ERROR TS2322 f7
export const f8: Either<renders Foo, string> = 'a';
export const f9: Either<renders Foo, string> = <Bar />; // ERROR TS2322 f9
export const f10: Item<(renders Foo)[]> = <Baz />;
export const f11: Item<(renders Foo)[]> = <Bar />; // ERROR TS2322 f11
export const f12: Slots<'svg'> = { svg: 'svg' };
export const f13: Slots<'svg'> = { svg: <Icon /> }; // ERROR TS2322 svg
export const f14: Layout<renders Foo> = { header: <Foo />, footer() {} };
export const f15: Layout<renders Foo> = { header: <Bar />, footer() {} }; // ERROR TS2322 header

// An element that renders its children is one of what they are.
export const g1: One<renders Foo> = <Box><Baz /></Box>;
export const g2: One<renders Foo> = <Box><Bar /></Box>; // ERROR TS2322 g2
export const g3: One<renders Foo> = <Box>{on ? <Foo /> : null}</Box>; // ERROR TS2322 g3
export const g4: One<renders Foo | null> = <Box>{on ? <Foo /> : null}</Box>;
export const g5: Maybe<renders Foo> = <Box>{on ? <Foo /> : null}</Box>;
export const g6: Maybe<renders Foo> = <Optional />;
export const g7: One<(renders Foo)[]> = <Box>{foos}</Box>;
export const g8: One<string> = <Box>{'a'}</Box>;
export const g9: One<string> = <Box>{1}</Box>; // ERROR TS2322 g9
export const g10: One<string> = <Box><p /></Box>; // ERROR TS2322 g10
export const g11: One<string> = <Box><Foo /></Box>; // ERROR TS2322 g11
export const g12: One<string> = <Outer><Box>{'a'}</Box></Outer>;
export const g13: One<string> = <Outer><Box>{1}</Box></Outer>; // ERROR TS2322 g13
export const g14: One<string> = <Box>{'a'}{'b'}</Box>; // ERROR TS2322 g14
export const g15: One<string[]> = <Box>{'a'}{'b'}</Box>;
export const g16: One<string | null> = <Box>{'a'}</Box>;
export const g17: One<string | null> = <Box>{null}</Box>;
export const g18: One<string> = <Box>{on ? 'a' : null}</Box>; // ERROR TS2322 g18

// So is a fragment, whatever its children are.
declare const text: string;
export const i1: One<string> = <>{'a'}</>;
export const i2: One<string> = <>{text}</>;
export const i3: One<string> = <>a</>;
export const i4: One<string> = <>{1}</>; // ERROR TS2322 i4
export const i5: One<string> = <><p /></>; // ERROR TS2322 i5
export const i6: One<string> = <><Foo /></>; // ERROR TS2322 i6
export const i7: One<string> = <></>; // ERROR TS2322 i7
export const i8: One<string> = <>{'a'}{'b'}</>; // ERROR TS2322 i8
export const i9: One<string[]> = <>{'a'}{'b'}</>;
export const i10: One<string[]> = <>{'a'}{1}</>; // ERROR TS2322 i10
export const i11: One<'a'> = <>{'a'}</>;
export const i12: One<'a'> = <>{'b'}</>; // ERROR TS2322 i12
export const i13: One<string> = <>{on ? 'a' : 'b'}</>;
export const i14: One<string> = <>{on ? 'a' : 1}</>; // ERROR TS2322 i14
export const i15: One<string | number> = <>{on ? 'a' : 1}</>;
export const i16: One<string> = <>{on ? 'a' : null}</>; // ERROR TS2322 i16
export const i17: One<string | null> = <>{on ? 'a' : null}</>;
export const i18: One<string | null> = <>{'a'}</>;
export const i19: One<null> = <>{null}</>;
export const i20: Maybe<string> = <>{'a'}</>;
export const i21: Maybe<string> = <>{on ? 'a' : null}</>;
export const i22: Maybe<string> = <></>;
export const i23: Maybe<string> = <>{1}</>; // ERROR TS2322 i23
export const i24: One<string> = <><>{'a'}</></>;
export const i25: One<string> = <><>{1}</></>; // ERROR TS2322 i25
export const i26: One<string> = <Box><>{'a'}</></Box>;
export const i27: One<string> = <Box><>{1}</></Box>; // ERROR TS2322 i27
export const i28: One<string> = <><Box>{'a'}</Box></>;
export const i29: One<string> = <><Box>{1}</Box></>; // ERROR TS2322 i29
export const i30: One<string | renders Foo> = <>{'a'}</>;
export const i31: One<string | renders Foo> = <><Baz /></>;
export const i32: One<string | renders Foo> = <>{'a'}<Foo /></>; // ERROR TS2322 i32
export const i33: One<string> = on ? <>{'a'}</> : <>{'b'}</>;
export const i34: One<string> = <>@if (on) { <>{'a'}</> } @else { <>{'b'}</> }</>;
export const i35: One<string> = <>@if (on) { <>{'a'}</> } @else { <>{1}</> }</>; // ERROR TS2322 i35
export const i36: One<Node> = <>{'a'}</>;
export const i37: renders Foo = <>{'a'}</>; // ERROR TS2322 i37
export const i38: renders Foo = <>{1}</>; // ERROR TS2322 i38
export const i39: renders Foo = <Box><>{'a'}</></Box>; // ERROR TS2322 i39
export const i40: renders? Foo = <></>;
export const i41: renders? Foo = <>{null}</>;
export const i42: renders? Foo = <>{'a'}</>; // ERROR TS2322 i42
export const i43: renders* Foo = <>{'a'}<Foo /></>; // ERROR TS2322 i43
export const i44: string = <>{'a'}</>; // ERROR TS2322 i44
export const i45 = <Frame<string> header={<>{'a'}</>} footer={<></>} />;
export const i46 = <Frame<string> header={<>{1}</>} />; // ERROR TS2322 header
export function i47(): One<string> { return <>{text}</>; }
export function i48(): One<string> { return <>{1}</>; } // ERROR TS2322 return
export const i49: One<string> = @if (on) { <>{'a'}</> } @else { <>b</> };
export const i50: One<string> = @if (on) { <>{'a'}</> }; // ERROR TS2322 i50
export const i51: Maybe<string> = @if (on) { <>{'a'}</> };
export const i52: One<string[]> = @for (const item of [text]) { <>{item}</> };
export const i53: One<string[]> = @for (const item of [1, 2]) { <>{item}</> }; // ERROR TS2322 i53
export const i54 = <Frame<string> header={@if (on) { <>{'a'}</> } @else { <>b</> }} />;
export const i55 = <Frame<string> header={@if (on) { <>{'a'}</> } @else { <>{1}</> }} />; // ERROR TS2322 header

// A function that isn't a component can have a render type for its children.
function Text(props: { children?: One<string> }) @{ <p>{props.children}</p> }
function Any(props: { children?: Node }) @{ <p>{props.children}</p> }
export const j1 = <Text><>a</></Text>;
export const j2 = <Text>{<>a</>}</Text>;
export const j3 = <Text><>{'a'}</></Text>;
export const j4 = <Text>@if (on) { <>a</> } @else { <>b</> }</Text>;
export const j5 = <Any><>a</><p /></Any>;

// The type inferred for T is the element's, not that of what it renders.
const listed = list(<>a</>);
const boxed = list(<Box>{'a'}</Box>);
export const j6: Node[] = [...listed, ...boxed];
export const j7: string[] = listed; // ERROR TS2322 j7
export const j8: string[] = boxed; // ERROR TS2322 j8

// Where the children are an array, what is in a fragment can be one of its items.
component Texts(children: One<string[]>) @{ <p>{children}</p> }
component Items(children: One<One<string>[]>) @{ <p>{children}</p> }
component Foos(children: One<(renders Foo)[]>) @{ <p>{children}</p> }
function Strings(props: { children?: One<string[]> }) @{ <p>{props.children}</p> }
export const k1 = <Texts><>{'a'}{'b'}</></Texts>;
export const k2 = <Texts><><>{'a'}{'b'}</></></Texts>;
export const k3 = <Texts><>{'a'}{1}</></Texts>; // ERROR TS2322 {1}
export const k4 = <Texts><>a</></Texts>; // ERROR TS2322 <>
export const k5 = <Texts>@for (const item of [text]) { <>{item}</> }</Texts>;
export const k6 = <Foos><><Foo /><Baz /></></Foos>;
export const k7 = <Foos><><Foo /><Bar /></></Foos>; // ERROR TS2322 <Bar
export const k8 = <Foos><><Foo /></></Foos>; // ERROR TS2322 <>
export const k9 = <Foos><>{on && <Foo />}<Foo /></></Foos>; // ERROR TS2322 {on
export const k10 = <Strings><>{'a'}{'b'}</></Strings>;
// An element that renders a string is no string, so only a render type takes it as an item.
export const k11 = <Texts><>{'a'}<Box>{'b'}</Box></></Texts>; // ERROR TS2322 <Box
export const k12 = <Items><>{'a'}<Box>{'b'}</Box></></Items>;
export const k13 = <Items><>{'a'}<Box>{1}</Box></></Items>; // ERROR TS2322 <Box
export const k14 = <Foos><><Box><Foo /></Box><Baz /></></Foos>;
export const k15 = <Texts>@for (const item of [text]) { <>{1}</> }</Texts>; // ERROR TS2322 {1}

// Without a render type to fit, a fragment is any other element: these compiled before.
declare function use<T>(value: T): [T, (value: T) => void];
export function plain() {
	let content = <>{text}</>;
	if (on) content = <p />;
	let block = <>@if (on) { <>a</> }</>;
	block = <p />;
	let branch = @if (on) { <>a</> } @else { <>b</> };
	branch = <p />;
	let empty = <><></></>;
	empty = <p />;
	const [state, set] = use(<>a</>);
	set(<p />);
	return [content, block, branch, empty, state];
}

export const h1 = <Frame header={<Foo />} />;
export const h2 = <Frame header={1} footer="a" />; // ERROR TS2322 footer
export const h3 = <Frame<renders Foo> header={<Baz />} footer={null} />;
export const h4 = <Frame<renders Foo> header={<Bar />} />; // ERROR TS2322 header
export const h5 = <FooFrame header={<Baz />} />;
export const h6 = <FooFrame header={<Bar />} />; // ERROR TS2322 header
export const h7: (renders Foo)[] = list(<Baz />);
export const h8: (renders Foo)[] = list(<Bar />); // ERROR TS2322 h8
export component Frame1<T extends Node>(item: T) { return <Frame<T> header={item} />; }
export component Frame2<T extends Node>(item: T) { return <Frame<T> header={<Box>{item}</Box>} />; }
export component Frame3<T extends Node>(item: T) { return <Frame<T> header={<Foo />} />; } // ERROR TS2322 header
export function widen<T extends Node>(item: renders T): Node { return item; }
export function narrow<T extends Node>(item: renders T): T { return item; } // ERROR TS2322 return
`;

/** What a target's own components render: their children, or a fallback. */
export const WRAPPER_CASES = {
	react: `import { Activity, createContext, Fragment, lazy, memo, Profiler, StrictMode, Suspense } from 'react';
import type { ComponentType } from 'react';
import type { One } from 'generic';
import { Bar, Baz, Foo, Menu, MenuItem } from 'library';
import * as Library from 'library';

declare const Anything: any;
declare const Unknown: ComponentType<{}>;
declare const on: boolean;
const Memo = memo(MenuItem);
const Lazy = lazy(async () => ({ default: MenuItem }));
const MemoBaz = memo(Baz);
const Context = createContext(1);
const table = { MenuItem, Bar };

export const a1: renders MenuItem = <Memo />;
export const a2: renders MenuItem = <Lazy />;
export const a3: renders Foo = <MemoBaz />;
export const a4: renders Bar = <MemoBaz />; // ERROR TS2322 a4
export const a5: renders? Memo = <MenuItem />;
export const a6: renders MenuItem = <Library.BlueMenuItem />;
export const a7: renders MenuItem = <table.MenuItem />;
export const a8: renders MenuItem = <table.Bar />; // ERROR TS2322 a8
export const b1 = <Menu><Fragment key="a"><MenuItem /></Fragment></Menu>;
export const b2 = <Menu><Fragment key="a"><Bar /></Fragment></Menu>; // ERROR TS2322 <Fragment
export const b3 = <Menu><Context.Provider value={1}><MenuItem /></Context.Provider></Menu>;
export const b4 = <Menu><Context value={1}><MenuItem /></Context></Menu>;
export const b5 = <Menu><Context value={1}><Bar /></Context></Menu>; // ERROR TS2322 <Context
export const b6 = <Menu><Suspense fallback={<MenuItem />}><MenuItem /></Suspense></Menu>;
export const b7 = <Menu><Suspense fallback={<Bar />}><MenuItem /></Suspense></Menu>; // ERROR TS2322 <Suspense
export const b8 = <Menu><Suspense><MenuItem />{on && <MenuItem />}</Suspense></Menu>;
export const b9 = <Menu><Profiler id="a" onRender={() => {}}><MenuItem /></Profiler></Menu>;
export const b10 = <Menu><Activity mode="hidden"><MenuItem /></Activity></Menu>;
export const b11 = <Menu><StrictMode><MenuItem /></StrictMode></Menu>; // ERROR TS2322 <StrictMode
export const t1: One<string> = <Fragment>{'a'}</Fragment>;
export const t2: One<string> = <Fragment>{1}</Fragment>; // ERROR TS2322 t2
export const t3: One<string> = <Context.Provider value={1}>{'a'}</Context.Provider>; // ERROR TS2322 t3
export const t4: One<string> = <Suspense fallback="b">{'a'}</Suspense>;
export const t5: One<string> = <Suspense fallback={1}>{'a'}</Suspense>; // ERROR TS2322 t5
function Text(props: { children: One<string> }) @{ <p>{props.children}</p> }
export const t6 = <Text><>{'a'}</></Text>;
export const t7 = <Text><>{1}</></Text>; // ERROR TS2322 {1}
export const t8 = <Text>@if (Math.random() > 0.5) { <>a</> } @else { <>{1}</> }</Text>; // ERROR TS2322 {1}
export const c1 = <Menu><Anything /></Menu>;
export const c2 = <Menu><Unknown /></Menu>; // ERROR TS2322 <Unknown
export const c3 = <Menu><Anything><Bar /></Anything></Menu>;
export const c4: ComponentType<{}> = MenuItem;
`,
	preact: `import { createContext, Fragment } from 'preact';
import { lazy, memo, Suspense } from 'preact/compat';
import type { One } from 'generic';
import { Bar, Baz, Foo, Menu, MenuItem } from 'library';

declare const Anything: any;
const Memo = memo(MenuItem);
const Lazy = lazy(async () => ({ default: MenuItem }));
const MemoBaz = memo(Baz);
const Context = createContext(1);

export const a1: renders MenuItem = <Memo />;
export const a2: renders MenuItem = <Lazy />;
export const a3: renders Foo = <MemoBaz />;
export const a4: renders Bar = <MemoBaz />; // ERROR TS2322 a4
export const b1 = <Menu><Fragment key="a"><MenuItem /></Fragment></Menu>;
export const b2 = <Menu><Fragment key="a"><Bar /></Fragment></Menu>; // ERROR TS2322 <Fragment
export const b3 = <Menu><Context.Provider value={1}><MenuItem /></Context.Provider></Menu>;
export const b4 = <Menu><Context.Provider value={1}><Bar /></Context.Provider></Menu>; // ERROR TS2322 <Context
export const b6 = <Menu><Suspense fallback={<MenuItem />}><MenuItem /></Suspense></Menu>;
export const b7 = <Menu><Suspense fallback={<Bar />}><MenuItem /></Suspense></Menu>; // ERROR TS2322 <Suspense
export const t1: One<string> = <Fragment>{'a'}</Fragment>;
export const t2: One<string> = <Fragment>{1}</Fragment>; // ERROR TS2322 t2
export const t3: One<string> = <Context.Provider value={1}>{'a'}</Context.Provider>; // ERROR TS2322 t3
export const t4: One<string> = <Suspense fallback="b">{'a'}</Suspense>;
export const t5: One<string> = <Suspense fallback={1}>{'a'}</Suspense>; // ERROR TS2322 t5
function Text(props: { children: One<string> }) @{ <p>{props.children}</p> }
export const t6 = <Text><>{'a'}</></Text>;
export const t7 = <Text><>{1}</></Text>; // ERROR TS2322 {1}
export const t8 = <Text>@if (Math.random() > 0.5) { <>a</> } @else { <>{1}</> }</Text>; // ERROR TS2322 {1}
export const c1 = <Menu><Anything /></Menu>;
`,
	solid: `import { createContext, Errored, For, lazy, Loading, Match, Show, Switch } from 'solid-js';
import type { One } from 'generic';
import { Bar, Foo, Menu, MenuItem } from 'library';

declare const Anything: any;
declare const on: boolean;
const Lazy = lazy(async () => ({ default: MenuItem }));
const Context = createContext(1);

export const a2: renders MenuItem = <Lazy />;
export const b3 = <Menu><Context value={1}><MenuItem /></Context></Menu>;
export const b4 = <Menu><Context value={1}><Bar /></Context></Menu>; // ERROR TS2322 <Context
export const b6 = <Menu><Loading fallback={<MenuItem />}><MenuItem /></Loading></Menu>;
export const b7 = <Menu><Loading fallback={<Bar />}><MenuItem /></Loading></Menu>; // ERROR TS2322 <Loading
export const b8 = <Menu><Errored fallback={() => <Bar />}><MenuItem /></Errored></Menu>; // ERROR TS2322 <Errored
export const b9 = <Menu><Show when={on}><MenuItem /></Show></Menu>;
export const b10: renders? Foo = <Show when={on}><Foo /></Show>;
export const b11: renders Foo = <Show when={on}><Foo /></Show>; // ERROR TS2322 b11
export const b12: renders Foo = <Show when={on} fallback={<Foo />}><Foo /></Show>;
export const b13 = <Menu><For each={[1]}>{() => <MenuItem />}</For></Menu>;
export const b14 = <Menu><For each={[1]}>{() => <Bar />}</For></Menu>; // ERROR TS2322 <For
export const b15 = <Menu><Switch><Match when={on}><MenuItem /></Match></Switch></Menu>;
export const t3: One<string> = <Context value={1}>{'a'}</Context>; // ERROR TS2322 t3
export const t4: One<string> = <Loading fallback="b">{'a'}</Loading>;
export const t5: One<string> = <Loading fallback={1}>{'a'}</Loading>; // ERROR TS2322 t5
function Text(props: { children: One<string> }) @{ <p>{props.children}</p> }
export const t6 = <Text><>{'a'}</></Text>;
export const t7 = <Text><>{1}</></Text>; // ERROR TS2322 {1}
export const t8 = <Text>@if (Math.random() > 0.5) { <>a</> } @else { <>{1}</> }</Text>; // ERROR TS2322 {1}
export const c1 = <Menu><Anything /></Menu>;
`,
	vue: `import { Fragment, KeepAlive } from 'vue';
import type { One } from 'generic';
import { Bar, Menu, MenuItem } from 'library';

declare const Anything: any;

export const b1 = <Menu><Fragment><MenuItem /></Fragment></Menu>;
export const b2 = <Menu><Fragment><Bar /></Fragment></Menu>; // ERROR TS2322 <Fragment
export const b3 = <Menu><KeepAlive><MenuItem /></KeepAlive></Menu>;
export const b4 = <Menu><KeepAlive><Bar /></KeepAlive></Menu>; // ERROR TS2322 <KeepAlive
export const t1: One<string> = <Fragment>{'a'}</Fragment>;
export const t2: One<string> = <Fragment>{1}</Fragment>; // ERROR TS2322 t2
export const t4: One<string> = <KeepAlive>{'a'}</KeepAlive>;
export const c1 = <Menu><Anything /></Menu>;
`,
	hono: `import { createContext, ErrorBoundary, Fragment, memo, Suspense } from 'hono/jsx';
import type { One } from 'generic';
import { Bar, Baz, Foo, Menu, MenuItem } from 'library';

declare const Anything: any;
const Memo = memo(MenuItem);
const MemoBaz = memo(Baz);
const Context = createContext(1);

export const a1: renders MenuItem = <Memo />;
export const a3: renders Foo = <MemoBaz />;
export const a4: renders Bar = <MemoBaz />; // ERROR TS2322 a4
export const b1 = <Menu><Fragment key="a"><MenuItem /></Fragment></Menu>;
export const b2 = <Menu><Fragment key="a"><Bar /></Fragment></Menu>; // ERROR TS2322 <Fragment
export const b3 = <Menu><Context.Provider value={1}><MenuItem /></Context.Provider></Menu>;
export const b4 = <Menu><Context.Provider value={1}><Bar /></Context.Provider></Menu>; // ERROR TS2322 <Context
export const b6 = <Menu><Suspense fallback={<MenuItem />}><MenuItem /></Suspense></Menu>;
export const b7 = <Menu><Suspense fallback={<Bar />}><MenuItem /></Suspense></Menu>; // ERROR TS2322 <Suspense
export const b8 = <Menu><ErrorBoundary fallback={<Bar />}><MenuItem /></ErrorBoundary></Menu>; // ERROR TS2322 <ErrorBoundary
export const t1: One<string> = <Fragment>{'a'}</Fragment>;
export const t2: One<string> = <Fragment>{1}</Fragment>; // ERROR TS2322 t2
export const t3: One<string> = <Context.Provider value={1}>{'a'}</Context.Provider>; // ERROR TS2322 t3
export const t4: One<string> = <Suspense fallback="b">{'a'}</Suspense>;
export const t5: One<string> = <Suspense fallback={1}>{'a'}</Suspense>; // ERROR TS2322 t5
function Text(props: { children: One<string> }) @{ <p>{props.children}</p> }
export const t6 = <Text><>{'a'}</></Text>;
export const t7 = <Text><>{1}</></Text>; // ERROR TS2322 {1}
export const t8 = <Text>@if (Math.random() > 0.5) { <>a</> } @else { <>{1}</> }</Text>; // ERROR TS2322 {1}
export const c1 = <Menu><Anything /></Menu>;
`,
};

/**
 * A component can't say that it renders itself, in one step or in more. Vue's
 * component is a `const`, so there TypeScript reports the error on its name (TS2502).
 */
export const CYCLE_LIBRARY = `import { Second } from 'cycles';

export component First() renders Second { return <Second />; } // ERROR TS2344 Second / TS2502 First
`;

export const CYCLE_CASES = `import { First } from 'cycle-library';

export component Second() renders? First @{ <First /> } // ERROR TS2344 First / TS2502 Second
export component Self() renders Self { return <Self />; } // ERROR TS2344 Self / TS2502 Self(
export component Fine() renders* Other @{ <Other /> }
export component Other() { return <b />; }
export component ViaUnion() renders (Other | ViaUnion) { return <Other />; } // ERROR TS2344 Other / TS2502 ViaUnion
export component Outside() renders First { return <First />; }
export component Recursive(depth: number) renders? Other @{ @if (depth > 0) { <Recursive depth={depth - 1} /> } }
`;

/**
 * The rules the compiler checks: the error's code and the text it is at, or
 * `null` where there is none.
 *
 * @type {Array<[title: string, source: string, expected: [code: string, at: string] | null]>}
 */
export const COMPONENT_RULE_CASES = [
	[
		'a component in a component',
		'component A() { component B() @{ <b /> } return <B />; }',
		['TSRX4008', 'B'],
	],
	[
		'a component in a block of a component',
		'component A(on: boolean) { if (on) { component B() @{ <b /> } } return null; }',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook',
		'function useMenu() { component B() @{ <b /> } return B; }',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook that is an arrow',
		'const useMenu = () => { component B() @{ <b /> } return B; };',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook that is a method',
		'const api = { useMenu() { component B() @{ <b /> } return B; } };',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook that is a property',
		'const api = { useMenu: () => { component B() @{ <b /> } return B; } };',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook that is a class field',
		'class C { useMenu = () => { component B() @{ <b /> } return B; }; }',
		['TSRX4008', 'B'],
	],
	[
		'a component in a hook that is assigned',
		'api.useMenu = () => { component B() @{ <b /> } return B; };',
		['TSRX4008', 'B'],
	],
	[
		'a component in a function with a computed name',
		'const api = { [useMenu]() { component B() @{ <b /> } return B; } };',
		null,
	],
	['a component in a function', 'function create() { component B() @{ <b /> } return B; }', null],
	[
		'a component in a function in a component',
		'component A() { function create() { component B() @{ <b /> } return B; } return <p>{typeof create}</p>; }',
		null,
	],
	[
		'a component in a method of a component',
		'component A() { class C { m() { component B() @{ <b /> } return B; } } return <p>{typeof C}</p>; }',
		null,
	],
	['`this` in a component', 'component A() { this.x = 1; return null; }', ['TSRX4009', 'this']],
	['`this` alone', 'component A() { this; return null; }', ['TSRX4009', 'this']],
	[
		'`this` in an arrow',
		'component A() { const f = () => this; return <p>{typeof f}</p>; }',
		['TSRX4009', 'this'],
	],
	[
		'`this` in a default',
		'component A(x: unknown = this) { return <p>{typeof x}</p>; }',
		['TSRX4009', 'this'],
	],
	[
		'`this` in a class or a function',
		'component A() { class C { m() { return this; } } function f(this: C) { return this; } return <p>{typeof C}{typeof f}</p>; }',
		null,
	],
	[
		'assigning to a parameter',
		'component A(p: number) { p = 1; return <p>{p}</p>; }',
		['TSRX4005', 'p'],
	],
	[
		'assigning to a renamed parameter',
		"component A('a' as b: string) { b = 'x'; return <p>{b}</p>; }",
		['TSRX4005', 'b'],
	],
	[
		'assigning to a destructured parameter',
		'component A(r as { min }: { min: number }) { min++; return <p>{min}</p>; }',
		['TSRX4005', 'min'],
	],
	[
		'assigning to the rest parameter',
		'component A(...rest: { a?: string }) { rest = {}; return <p>{rest.a}</p>; }',
		['TSRX4005', 'rest'],
	],
	[
		'assigning in a pattern',
		'component A(p: number) { [p] = [1]; return <p>{p}</p>; }',
		['TSRX4005', 'p'],
	],
	[
		'assigning in a loop head',
		'component A(p: number) { for (p of [1]) {} return <p>{p}</p>; }',
		['TSRX4005', 'p'],
	],
	[
		'assigning in a callback',
		'component A(p: number) { const f = () => { p = 1; }; return <p>{p}{typeof f}</p>; }',
		['TSRX4005', 'p'],
	],
	[
		'assigning to a name that shadows a parameter',
		'component A(p: number) { const f = (p: number) => { p = 1; return p; }; return <p>{f(p)}</p>; }',
		null,
	],
	[
		'assigning to the only parameter, a rest',
		'component A(...props: { a?: string }) { props = {}; return <p>{props.a}</p>; }',
		['TSRX4005', 'props'],
	],
	['`this` in a tag', 'component A() { return <this.B />; }', ['TSRX4009', 'this']],
	['`this` as a tag', 'component A() { return <this></this>; }', ['TSRX4009', 'this']],
	[
		'`this` in a class field',
		'component A() { class C { x = this; } return <p>{typeof C}</p>; }',
		null,
	],
	[
		'`this` in the key of a class field',
		'component A() { class C { [this] = 1; } return <p>{typeof C}</p>; }',
		['TSRX4009', 'this'],
	],
	[
		'`renders T` for the children',
		'component A<T extends Node>(children: T) renders T { return children; }',
		null,
	],
	[
		'`renders? T` for the children',
		'component A<T extends Node>(children?: T) renders? T { return children; }',
		null,
	],
	[
		'`renders T` for another prop',
		'component A<T extends Node>(header: T) renders T { return header; }',
		['TSRX4006', 'renders T'],
	],
	[
		'`renders T` where the children are another type',
		'component A<T extends Node>(children: T[]) renders T { return children[0]; }',
		['TSRX4006', 'renders T'],
	],
	[
		'`renders* T`',
		'component A<T extends Node>(children: T) renders* T { return children; }',
		['TSRX4006', 'renders* T'],
	],
	[
		'a type parameter in a union',
		'component A<T extends Node>(children: T) renders (T | B) { return children; }',
		['TSRX4006', 'renders (T | B)'],
	],
	[
		'`renders T` of a function around the component',
		'function a<T extends Node>() { component A(children: T) renders T { return children; } return A; }',
		null,
	],
	[
		'`renders* T` of a function around the component',
		'function a<T extends Node>() { component A(children: T) renders* T { return children; } return A; }',
		['TSRX4006', 'renders* T'],
	],
	[
		'type parameters outside a clause',
		'type A<T extends Node, U extends Node> = { a: renders T; b(c: renders? U): renders (T | U) };',
		null,
	],
	[
		'`renders* T` outside a clause',
		'type A<T extends Node> = renders* T;',
		['TSRX4006', 'renders* T'],
	],
	[
		'`renders* T` as the type of a prop',
		'component A<T extends Node>(items: renders* T) { return <p>{items}</p>; }',
		['TSRX4006', 'renders* T'],
	],
	[
		'a type parameter in a union outside a clause',
		'type A<T extends Node> = renders? (B | T);',
		['TSRX4006', 'renders? (B | T)'],
	],
	[
		"a type parameter in a union with 'svg'",
		"type A<T extends Node> = renders ((T | 'svg'));",
		['TSRX4006', "renders ((T | 'svg'))"],
	],
	[
		'an inferred type in a union',
		'type A<T> = T extends (infer U extends Node)[] ? renders (U | B) : null;',
		['TSRX4006', 'renders (U | B)'],
	],
	[
		'`renders* K` for the key of a mapped type',
		'type A<T extends string> = { [K in T]: renders* K };',
		['TSRX4006', 'renders* K'],
	],
	[
		'a function that declares what it renders',
		'function a(): renders B { return <B />; }',
		['TSRX4006', 'renders B'],
	],
	[
		'an arrow that declares what it renders',
		'const a = (): (renders? B) => null;',
		['TSRX4006', 'renders? B'],
	],
	[
		'a method that declares what it renders',
		'class C { a(): renders B { return <B />; } }',
		['TSRX4006', 'renders B'],
	],
	[
		'a type of function that renders',
		'type A = (index: number) => renders B; let a: { b(): renders* B; };',
		null,
	],
	[
		'assigning to a property of a parameter',
		'component A(p: { x: number }) { p.x = 1; return <p>{p.x}</p>; }',
		null,
	],
];
