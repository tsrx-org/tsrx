import {
	createVaporSSRApp,
	onActivated,
	onBeforeMount,
	onBeforeUnmount,
	onBeforeUpdate,
	onMounted,
	onUnmounted,
	onUpdated,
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

function KeptTry() @{
	<div class="kept">
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onActivated(() => events.push('catch activated'));
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// The @try is inside a component that is a KeepAlive's branch.
function KeptNested() @{
	<div>
		<VaporKeepAlive>
			@if (shown.value) {
				<KeptTry />
			} @else {
				<span class="other">{'other'}</span>
			}
		</VaporKeepAlive>
		<span class="after">{'after'}</span>
	</div>
}

function Second() @{
	if (broken.value) throw new Error('second');
	<em>{'kid2'}</em>
}

// Both bodies throw; the inner @catch's component throws as it renders, and
// comes before the outer body's own error.
function OuterSuppress() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					events.push('inner catch ' + String(err));
					<p class="ic">
						<CatchThrower />
					</p>
				}
				<Second />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// As above, but the outer body's own error comes first.
function InnerAfter() @{
	<div>
		@try {
			<div class="ob">
				<Second />
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					events.push('inner catch ' + String(err));
					onMounted(() => events.push('inner catch mounted'));
					<p class="ic">
						<CatchThrower />
					</p>
				}
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// Both bodies throw, and the inner @catch's own code throws as it renders.
function InnerInline() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					events.push('inner catch ' + String(err));
					if (broken.value) throw new Error('inline');
					<p class="ic">{String(err)}</p>
				}
				<Second />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// Both bodies throw, the outer body's first, and then the inner @catch's
// parameter pattern throws as the boundary calls its fallback.
function InnerParam() @{
	<div>
		@try {
			<div class="ob">
				<Second />
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch ({ cause: { code } }) {
					<p class="ic">{String(code)}</p>
				}
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function MountThrower() @{
	onMounted(() => {
		if (broken.value) throw new Error('mounted');
	});
	<s>{'mt'}</s>
}

// Both bodies throw, and a component of the outer body throws as it mounts.
function OuterMounted() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					events.push('inner catch ' + String(err));
					<p class="ic">{String(err)}</p>
				}
				<MountThrower />
				<Second />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// Both bodies throw, the outer body's first, and the inner @catch's
// before-mount hook throws.
function InnerBeforeMount() @{
	<div>
		@try {
			<section>
				<Second />
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					onBeforeMount(() => {
						throw new Error('catch bm');
					});
					<p>{String(err)}</p>
				}
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

const tick = ref(0);

function Ticker() @{
	onMounted(() => {
		tick.value++;
	});
	<s>{'t'}</s>
}

// Both bodies throw, and the outer body's own statement reads a ref that a
// component of it changes as it mounts.
function ReactiveOuter() @{
	<div>
		@try {
			const seen = tick.value;
			<section data-seen={String(seen)}>
				<Ticker />
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					events.push('inner catch ' + String(err));
					<p>
						<CatchThrower />
					</p>
				}
				<Second />
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function Boom(props: { m: string }) @{
	if (broken.value) throw new Error(props.m);
	<em>{props.m}</em>
}

// Nested @trys whose bodies all throw; each @catch but the outermost throws
// again, the innermost its own error.
function Layer(props: { n: number; top: number }) @{
	@try {
		<section class={'l' + props.n}>
			@if (props.n > 0) {
				<Layer n={props.n - 1} top={props.top} />
			}
			<Boom m={'body ' + props.n} />
		</section>
	} @catch (err) {
		events.push('catch ' + props.n);
		@if (props.n === 0) {
			<Boom m="leaf catch" />
		} @else if (props.n !== props.top) {
			<Boom m={(err as Error).message} />
		} @else {
			<b class="caught">{(err as Error).message}</b>
		}
	}
}

function Deep() @{
	<div>
		<Layer n={10} top={10} />
		<span class="after">{'after'}</span>
	</div>
}

function layer_html(n: number): string {
	return (
		'<section class="l' +
		n +
		'">' +
		(n > 0 ? layer_html(n - 1) : '<!---->') +
		'<em>body ' +
		n +
		'</em></section>'
	);
}

function ActivatedKid() @{
	onActivated(() => events.push('kid activated'));
	<i class="kid">{'kid'}</i>
}

// The body, the @catch and a component in the @catch each register an
// activated hook, in a KeepAlive's branch.
function KeptKid() @{
	<div>
		<VaporKeepAlive>
			@if (shown.value) {
				@try {
					onActivated(() => events.push('body activated'));
					<div class="body">
						<Thrower />
					</div>
				} @catch (err) {
					onActivated(() => events.push('catch activated'));
					<ActivatedKid />
				}
			} @else {
				<span class="other">{'other'}</span>
			}
		</VaporKeepAlive>
		<span class="after">{'after'}</span>
	</div>
}

// The body registers update hooks.
function UpdateHooks() @{
	<div>
		@try {
			onBeforeUpdate(() => events.push('before update'));
			onUpdated(() => events.push('updated'));
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// The @catch's before-mount hook registers more hooks.
function NestedBeforeMount() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onBeforeMount(() => {
				events.push('first bm');
				onBeforeMount(() => events.push('second bm'));
				onMounted(() => events.push('mounted from bm'));
			});
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function Cleanup() @{
	onUnmounted(() => {
		if (broken.value) throw new Error('unmount');
	});
	<s>{'c'}</s>
}

// Both bodies throw; a component of the outer body throws as it unmounts.
function TeardownWhileWaiting() @{
	<div>
		@try {
			<section>
				<Cleanup />
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					<p>{String(err)}</p>
				}
				<Second />
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// Three nested @trys: the inner and outer bodies throw, the middle one
// renders, and the inner and middle @catches throw.
function MiddleRenders() @{
	<div>
		@try {
			<section>
				@try {
					<div class="mb">
						@try {
							<div class="ib">
								<Thrower />
							</div>
						} @catch (err) {
							events.push('inner catch ' + String(err));
							<CatchThrower />
						}
					</div>
				} @catch (err) {
					events.push('middle catch ' + String(err));
					<Boom m="middle catch" />
				}
				<Second />
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// As above, but the outer body's own error comes before the middle @try.
function MiddleRendersAfter() @{
	<div>
		@try {
			<section>
				<Second />
				@try {
					<div class="mb">
						@try {
							<div class="ib">
								<Thrower />
							</div>
						} @catch (err) {
							events.push('inner catch ' + String(err));
							<CatchThrower />
						}
					</div>
				} @catch (err) {
					events.push('middle catch ' + String(err));
					<Boom m="middle catch" />
				}
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function Late() @{
	onMounted(() => {
		if (broken.value) throw new Error('late');
	});
	<i class="late">{'late'}</i>
}

// The outer body throws first; a middle @try renders, and a component of its
// body throws as it mounts, before the inner @catch swaps in.
function ForwardLate() @{
	<div>
		@try {
			<section>
				<Second />
				@try {
					<div class="mb">
						<Late />
						@try {
							<div class="ib">
								<Thrower />
							</div>
						} @catch (err) {
							<b>{'inner caught'}</b>
						}
					</div>
				} @catch (err) {
					<Boom m="middle catch" />
				}
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// The @catch's mounted hook registers another.
function MountedRegistersMounted() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onMounted(() => {
				events.push('first');
				onMounted(() => events.push('second'));
			});
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function CatchRoot() @{
	onBeforeMount(() => {
		onActivated(() => events.push('root activated'));
	});
	<i class="root">{'root'}</i>
}

// The @catch's root component registers an activated hook as it mounts, in a
// KeepAlive's branch.
function KeptCatchRoot() @{
	<div>
		<VaporKeepAlive>
			@if (shown.value) {
				@try {
					<div class="body">
						<Thrower />
					</div>
				} @catch (err) {
					<CatchRoot />
				}
			} @else {
				<span class="other">{'other'}</span>
			}
		</VaporKeepAlive>
		<span class="after">{'after'}</span>
	</div>
}

function boom(message: string): string {
	if (broken.value) throw new Error(message);
	return message;
}

// The outer body renders; the inner @catch registers hooks, then its
// expression throws.
function InlineThrowHooks() @{
	<div>
		@try {
			<section>
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					onMounted(() => events.push('catch mounted'));
					onBeforeUnmount(() => events.push('catch before unmount'));
					<p>{boom('inline catch')}</p>
				}
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

const label = ref('L');

// Both bodies throw; the inner @catch changes a ref the outer body's
// statement read, then throws.
function InnerSetsRef() @{
	<div>
		@try {
			const seen = tick.value;
			<section data-seen={String(seen)}>
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (err) {
					tick.value = 1;
					<p>
						<CatchThrower />
					</p>
				}
				<Second />
			</section>
		} @catch (err) {
			events.push('outer catch ' + String(err));
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// Update hooks only the @catch registers, with an expression of its own.
function CatchUpdateHooks() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onBeforeUpdate(() => events.push('before update'));
			onUpdated(() => events.push('updated'));
			<b class="caught">{label.value}</b>
		}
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
		tick.value = 0;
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

	it("runs the inner @catch's mounted hook before the outer @try replaces it", async () => {
		const { app } = await hydrate(
			ReplayAfterUnmount,
			'<div><div class="ob"><div class="ib"><em>kid</em></div></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: catch comp</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['catch mounted', 'catch before unmount']);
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
	it("runs the activated hook of a @catch inside a KeepAlive branch's component as it first shows", async () => {
		const { app } = await hydrate(
			KeptNested,
			'<div><div class="kept"><div class="body"><em>kid</em></div></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><div class="kept"><b class="caught">Error: child</b></div><span class="after">after</span></div>',
			);
			expect(events).toEqual(['catch activated']);
		} finally {
			app.unmount();
		}
	});

	it('shows the error an inner @catch throws as it renders when the outer body throws too, as it comes first', async () => {
		const { app, handled } = await hydrate(
			OuterSuppress,
			'<div><div class="ob"><div class="ib"><em>kid</em></div><em>kid2</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: catch comp</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs an inner @catch when the outer body throws first, and keeps the outer body's error", async () => {
		const { app, handled } = await hydrate(
			InnerAfter,
			'<div><div class="ob"><em>kid2</em><div class="ib"><em>kid</em></div></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: second</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child', 'inner catch mounted']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});
	it("shows what an inner @catch's own code throws as it renders when the outer body throws too", async () => {
		const { app, handled } = await hydrate(
			InnerInline,
			'<div><div class="ob"><div class="ib"><em>kid</em></div><em>kid2</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: inline</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('runs an inner @catch, and shows what the outer body throws as it mounts, when both bodies throw', async () => {
		const { app, handled } = await hydrate(
			OuterMounted,
			'<div><div class="ob"><div class="ib"><em>kid</em></div><s>mt</s><em>kid2</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: mounted</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});
	it("keeps the outer body's first error when an inner @catch's parameter pattern throws after it", async () => {
		const { app, handled } = await hydrate(
			InnerParam,
			'<div><div class="ob"><em>kid2</em><div class="ib"><em>kid</em></div></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: second</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});
	it("keeps the outer body's first error when an inner @catch's before-mount hook throws after it", async () => {
		const { app, handled } = await hydrate(
			InnerBeforeMount,
			'<div><section><em>kid2</em><div class="ib"><em>kid</em></div></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: second</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs an inner @catch first when the outer body's statement reads a ref a body component changes as it mounts", async () => {
		const { app, handled } = await hydrate(
			ReactiveOuter,
			'<div><section data-seen="0"><s>t</s><div class="ib"><em>kid</em></div><em>kid2</em></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: catch comp</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('runs every @catch of ten nested @trys whose bodies all throw, innermost first', async () => {
		const { app, handled } = await hydrate(
			Deep,
			'<div>' + layer_html(10) + '<span class="after">after</span></div>',
		);
		// Each @catch renders in a flush of its own, innermost first.
		for (let i = 0; i < 4; i++) await flush();
		try {
			expect(strip()).toBe(
				'<div><b class="caught">leaf catch</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(Array.from({ length: 11 }, (_, n) => 'catch ' + n));
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs the activated hook of a component in the @catch, and the body's once, in a KeepAlive branch", async () => {
		const { app } = await hydrate(
			KeptKid,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe('<div><i class="kid">kid</i><span class="after">after</span></div>');
			expect([...events].sort()).toEqual(['body activated', 'catch activated', 'kid activated']);
		} finally {
			app.unmount();
		}
	});

	it("doesn't run the body's update hooks as the @catch swaps in", async () => {
		const { app } = await hydrate(
			UpdateHooks,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(events).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs the hooks a @catch's before-mount hook registers", async () => {
		const { app } = await hydrate(
			NestedBeforeMount,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['first bm', 'second bm', 'mounted from bm']);
		} finally {
			app.unmount();
		}
	});
	it('sends on what an outer body component throws as it unmounts while the outer @try waits for an inner one', async () => {
		const { app, handled } = await hydrate(
			TeardownWhileWaiting,
			'<div><section><s>c</s><div class="ib"><em>kid</em></div><em>kid2</em></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: second</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: unmount']);
		} finally {
			app.unmount();
		}
	});

	it('shows what a middle @catch throws for an inner one when the middle body rendered and the outer body throws', async () => {
		const { app, handled } = await hydrate(
			MiddleRenders,
			'<div><section><div class="mb"><div class="ib"><em>kid</em></div></div><em>kid2</em></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: middle catch</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child', 'middle catch Error: catch comp']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs an inner @catch's mounted hook before the outer @try replaces it for what its expression throws", async () => {
		const { app } = await hydrate(
			InlineThrowHooks,
			'<div><section><div class="ib"><em>kid</em></div></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: inline catch</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['catch mounted', 'catch before unmount']);
		} finally {
			app.unmount();
		}
	});

	it("doesn't run update hooks the @catch registers as it swaps in", async () => {
		label.value = 'L';
		const { app } = await hydrate(
			CatchUpdateHooks,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe('<div><b class="caught">L</b><span class="after">after</span></div>');
			expect(events).toEqual([]);
		} finally {
			app.unmount();
		}
	});
	it('renders the outer @catch only with the error that came first when an inner @catch changes what the outer body read', async () => {
		const { app } = await hydrate(
			InnerSetsRef,
			'<div><section data-seen="0"><div class="ib"><em>kid</em></div><em>kid2</em></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: catch comp</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['outer catch Error: catch comp']);
		} finally {
			app.unmount();
		}
	});
	it("keeps the outer body's first error over what a middle @catch throws after it", async () => {
		const { app, handled } = await hydrate(
			MiddleRendersAfter,
			'<div><section><em>kid2</em><div class="mb"><div class="ib"><em>kid</em></div></div></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: second</b><span class="after">after</span></div>',
			);
			expect(events).toEqual(['inner catch Error: child', 'middle catch Error: catch comp']);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});
	it('shows what a middle @catch throws for its own body, before the inner @catch swaps in', async () => {
		const { app, handled } = await hydrate(
			ForwardLate,
			'<div><section><em>kid2</em><div class="mb"><i class="late">late</i><div class="ib"><em>kid</em></div></div></section><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: middle catch</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('runs only the mounted hooks the @catch registered as it rendered, as Vue queues them', async () => {
		const { app } = await hydrate(
			MountedRegistersMounted,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(events).toEqual(['first']);
		} finally {
			app.unmount();
		}
	});

	it("runs the activated hook the @catch's root component registers as it mounts, in a KeepAlive branch", async () => {
		const { app } = await hydrate(
			KeptCatchRoot,
			'<div><div class="body"><em>kid</em></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe('<div><i class="root">root</i><span class="after">after</span></div>');
			expect(events).toEqual(['root activated']);
		} finally {
			app.unmount();
		}
	});
});
