import {
	createVaporSSRApp,
	onActivated,
	onBeforeUnmount,
	onMounted,
	ref,
	VaporKeepAlive,
} from 'vue';

// A @try body that throws as it hydrates shows its @catch once the page has
// mounted: what that @catch and the body route and run keeps the order of a
// client-only mount. Each server render is the body's (it throws only on the
// client). In its own file, as try-hydration-throw.test.tsrx is.

const broken = ref(false);
const late = ref(false);
const shown = ref(true);
const events: string[] = [];

function Thrower() @{
	if (broken.value) throw new Error('child');
	<em>{'kid'}</em>
}

function LateThrower() @{
	if (broken.value) throw new Error('late');
	<u>{'late'}</u>
}

function Enabler() @{
	onMounted(() => {
		late.value = true;
	});
	<i class="enabler">{'e'}</i>
}

// The body's own @if, switched on by a body component as it mounts, creates a component that throws.
function LateInBody() @{
	<div>
		@try {
			<div class="body">
				<Enabler />
				@if (late.value) {
					<LateThrower />
				}
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function CatchThrower() @{
	if (broken.value) throw new Error('catch comp');
	<i>{'ct'}</i>
}

// The inner @catch throws as it renders, so the outer @try replaces it.
function ReplayAfterUnmount() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					onBeforeUnmount(() => events.push('catch before unmount'));
					onMounted(() => events.push('catch mounted'));
					<p class="ic">
						<CatchThrower />
						{String(err)}
					</p>
				}
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function Kid() @{
	onMounted(() => events.push('kid mounted'));
	<i class="kid">{'kid'}</i>
}

// The @catch's root is a component.
function CatchRootComp() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onMounted(() => events.push('catch mounted ' + String(err)));
			<Kid />
		}
		<span class="after">{'after'}</span>
	</div>
}

// The @try is a KeepAlive's branch.
function KeptActivated() @{
	<div>
		<VaporKeepAlive>
			@if (shown.value) {
				@try {
					<div class="body">
						<Thrower />
					</div>
				} @catch (err) {
					onActivated(() => events.push('catch activated'));
					<b class="caught">{String(err)}</b>
				}
			} @else {
				<span class="other">{'other'}</span>
			}
		</VaporKeepAlive>
		<span class="after">{'after'}</span>
	</div>
}

const storage = document.createElement('div');

function existing(): Node {
	const node = document.createElement('p');
	node.className = 'existing';
	node.textContent = 'existing';
	storage.append(node);
	return node;
}

// The body renders a node that already sits in a detached container.
function ExistingNode() @{
	<div>
		@try {
			<>
				{existing()}
				<Thrower />
			</>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

async function hydrate(component: any, html: string) {
	container.innerHTML = html;
	const handled: string[] = [];
	const app = createVaporSSRApp(component);
	app.config.errorHandler = (error) => {
		handled.push(String(error));
	};
	app.config.warnHandler = () => {};
	app.mount(container);
	await flush();
	return { app, handled };
}

const strip = () => container.innerHTML.replace(/<!--.*?-->/g, '');

describe('tsrx-vue the @catch of a @try body that throws as it hydrates', () => {
	beforeEach(() => {
		broken.value = true;
		late.value = false;
		shown.value = true;
		events.length = 0;
	});

	it('shows the first error and sends on what a component the body creates after its render throws', async () => {
		const { app, handled } = await hydrate(
			LateInBody,
			'<div><div class="body"><i class="enabler">e</i><!----><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: late']);
		} finally {
			app.unmount();
		}
	});

	it("doesn't run the inner @catch's mounted hook after its boundary unmounted", async () => {
		const { app } = await hydrate(
			ReplayAfterUnmount,
			'<div><div class="ob"><div class="ib"><em>kid</em></div></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: catch comp</b><span class="after">after</span></div>',
			);
			expect(events).not.toContain('catch mounted');
		} finally {
			app.unmount();
		}
	});

	it("runs the @catch's mounted hook after its root component's", async () => {
		const { app } = await hydrate(
			CatchRootComp,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe('<div><i class="kid">kid</i><span class="after">after</span></div>');
			expect(events).toEqual(['kid mounted', 'catch mounted Error: child']);
		} finally {
			app.unmount();
		}
	});

	it('shows the @catch for a body that renders a node from a detached container', async () => {
		storage.innerHTML = '';
		const { app } = await hydrate(
			ExistingNode,
			'<div><!--[-->existing<em>kid</em><!--]--><span class="after">after</span></div>',
		);
		try {
			expect(container.querySelector('.caught')?.textContent).toBe('Error: child');
			expect(storage.querySelector('.caught')).toBe(null);
		} finally {
			app.unmount();
		}
	});

	it("runs the @catch's activated hook as a KeepAlive branch first shows", async () => {
		const { app } = await hydrate(
			KeptActivated,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['catch activated']);
		} finally {
			app.unmount();
		}
	});
});
