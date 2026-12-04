import { createVaporSSRApp, onBeforeMount, onMounted, onUnmounted, ref, watch } from 'vue';

// In its own file: vue-jsx-vapor caches the component proxies it makes with
// the instance of the first app that renders them (see
// try-inline-hydration.test.tsrx).

const broken = ref(false);

function Thrower() @{
	if (broken.value) throw new Error('child');
	<em class="kid">{'kid'}</em>
}

// The `@if` branch has a statement, so it renders through `TsrxScope`, whose
// setup runs it.
function ScopeBody() @{
	<div>
		@try {
			<div class="body">
				@if (true) {
					if (broken.value) throw new Error('scope');
					const label = 'L';
					<p>{label}</p>
				}
				{'text'}
			</div>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					broken.value = false;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function ChildBody() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
				{'text'}
			</div>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					broken.value = false;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function FragmentBody() @{
	<div>
		@try {
			<>
				<p class="body">{'text'}</p>
				<Thrower />
			</>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function RootScopeBody() @{
	@try {
		<section class="body">
			@if (true) {
				if (broken.value) throw new Error('root');
				const label = 'R';
				<p>{label}</p>
			}
		</section>
	} @catch (err) {
		<b class="caught">{String(err)}</b>
	}
}

// The body's own code registers a mounted hook that throws, on the boundary.
function MountedBody() @{
	<div>
		@try {
			onMounted(() => {
				throw new Error('mounted');
			});
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function TornDown() @{
	onUnmounted(() => {
		throw new Error('unmounted');
	});
	<i class="torn">{'torn'}</i>
}

// A component beside the one that throws throws as the @catch replaces it.
function TornDownBody() @{
	<div>
		@try {
			<div class="body">
				<TornDown />
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

const watched = ref(0);

function Watcher() @{
	watch(watched, () => {
		throw new Error('watched');
	});
	onMounted(() => {
		watched.value++;
	});
	<i class="watcher">{'watcher'}</i>
}

// A component beside the one that throws sets off a watcher that throws.
function WatcherBody() @{
	<div>
		@try {
			<div class="body">
				<Watcher />
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// The @catch's own code registers a mounted hook that throws.
function CatchMountedBody() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onMounted(() => {
				throw new Error('catch mounted');
			});
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

// The body's watcher throws, and the @catch's own mounted hook throws.
function WatcherCatchMountedBody() @{
	<div>
		@try {
			<div class="body">
				<Watcher />
				<Thrower />
			</div>
		} @catch (err) {
			onMounted(() => {
				throw new Error('catch mounted');
			});
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

const late = ref(false);

function Late() @{
	onUnmounted(() => {
		throw new Error('late unmounted');
	});
	<u class="late">{'late'}</u>
}

function Enabler() @{
	onMounted(() => {
		late.value = true;
	});
	<div class="enabler">
		@if (late.value) {
			<Late />
		}
	</div>
}

// A body component mounts another one as it mounts, which throws as it
// unmounts.
function LateBody() @{
	<div>
		@try {
			<div class="body">
				<Enabler />
				<Thrower />
			</div>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

function catch_label(err: unknown): string {
	if (broken_catch.value) throw new Error('catch render');
	return String(err);
}

const broken_catch = ref(false);

// The @catch's own code registers hooks, then its output throws.
function CatchHooksBody() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (err) {
			onBeforeMount(() => {
				throw new Error('catch before mount');
			});
			onMounted(() => {
				throw new Error('catch mounted');
			});
			<b class="caught">{catch_label(err)}</b>
		}
		<span class="after">{'after'}</span>
	</div>
}

async function hydrate(component: any, html: string) {
	container.innerHTML = html;
	const handled: string[] = [];
	const warnings: string[] = [];
	const app = createVaporSSRApp(component);
	app.config.errorHandler = (error) => {
		handled.push(String(error));
	};
	app.config.warnHandler = (message) => {
		warnings.push(message);
	};
	app.mount(container);
	await flush();
	return { app, handled, warnings };
}

const strip = () => container.innerHTML.replace(/<!--.*?-->/g, '');

describe('tsrx-vue a @try body that throws as it hydrates', () => {
	it('shows the @catch the server rendered for a branch scope that throws, with nothing of the body left', async () => {
		broken.value = true;
		const { app, handled, warnings } = await hydrate(
			ScopeBody,
			'<div><b class="caught">Error: scope</b><span class="after">after</span></div>',
		);
		const after = container.querySelector('.after');
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: scope</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual([]);
			// The server's `@catch` met the body's root: Vue says so, but no
			// longer that it recreated a root the boundary's block doesn't hold.
			expect(warnings.some((message) => message.includes('recreated root'))).toBe(false);

			(container.querySelector('.caught') as HTMLElement).click();
			await flush();
			expect(strip()).toBe(
				'<div><div class="body"><p>L</p>text</div><span class="after">after</span></div>',
			);
			expect(container.querySelector('.after')).toBe(after);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('replaces the body the server rendered when a component in it throws, and keeps what follows', async () => {
		broken.value = true;
		const { app, handled } = await hydrate(
			ChildBody,
			'<div><div class="body"><em class="kid">kid</em>text</div><span class="after">after</span></div>',
		);
		const after = container.querySelector('.after');
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(container.querySelector('.after')).toBe(after);
			expect(handled).toEqual([]);

			(container.querySelector('.caught') as HTMLElement).click();
			await flush();
			expect(strip()).toBe(
				'<div><div class="body"><em class="kid">kid</em>text</div><span class="after">after</span></div>',
			);
			expect(container.querySelector('.after')).toBe(after);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('replaces the whole of a fragment body the server rendered', async () => {
		broken.value = true;
		const { app, handled } = await hydrate(
			FragmentBody,
			'<div><!--[--><p class="body">text</p><em class="kid">kid</em><!--]--><span class="after">after</span></div>',
		);
		const after = container.querySelector('.after');
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(container.querySelector('.after')).toBe(after);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("shows the body's error in the @catch, and sends on what its own mounted hook throws", async () => {
		broken.value = true;
		const { app, handled } = await hydrate(
			MountedBody,
			'<div><div class="body"><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			// As when the @catch shows: the body's own hook isn't the boundary's.
			expect(handled).toEqual(['Error: mounted']);
		} finally {
			app.unmount();
		}
	});

	it('sends on what the body throws as the @catch replaces it', async () => {
		broken.value = true;
		const { app, handled } = await hydrate(
			TornDownBody,
			'<div><div class="body"><i class="torn">torn</i><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: unmounted']);
		} finally {
			app.unmount();
		}
	});

	it('lets what the body queued as it mounted run before the @catch replaces it', async () => {
		broken.value = true;
		watched.value = 0;
		const { app, handled } = await hydrate(
			WatcherBody,
			'<div><div class="body"><i class="watcher">watcher</i><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: watched</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("runs the @catch's own mounted hook", async () => {
		broken.value = true;
		const { app, handled } = await hydrate(
			CatchMountedBody,
			'<div><div class="body"><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: catch mounted']);
		} finally {
			app.unmount();
		}
	});

	it("runs the @catch's own mounted hook once when an error replaces the body's first", async () => {
		broken.value = true;
		watched.value = 0;
		const { app, handled } = await hydrate(
			WatcherCatchMountedBody,
			'<div><div class="body"><i class="watcher">watcher</i><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: watched</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: catch mounted']);
		} finally {
			app.unmount();
		}
	});

	it('sends on what a component the body mounted late throws as it unmounts', async () => {
		broken.value = true;
		late.value = false;
		const { app, handled } = await hydrate(
			LateBody,
			'<div><div class="body"><div class="enabler"><!----></div><!----></div><span class="after">after</span></div>',
		);
		try {
			expect(strip()).toBe(
				'<div><b class="caught">Error: child</b><span class="after">after</span></div>',
			);
			expect(handled).toEqual(['Error: late unmounted']);
		} finally {
			app.unmount();
		}
	});

	it("runs the @catch's own hooks, also when its output throws", async () => {
		broken.value = true;
		broken_catch.value = true;
		try {
			const { app, handled } = await hydrate(
				CatchHooksBody,
				'<div><div class="body"><!----></div><span class="after">after</span></div>',
			);
			try {
				expect(handled).toEqual([
					'Error: catch render',
					'Error: catch before mount',
					'Error: catch mounted',
				]);
			} finally {
				app.unmount();
			}
		} finally {
			broken_catch.value = false;
		}
	});

	it('shows the @catch the server rendered for the whole output of a component', async () => {
		broken.value = true;
		const { app, handled } = await hydrate(RootScopeBody, '<b class="caught">Error: root</b>');
		try {
			expect(strip()).toBe('<b class="caught">Error: root</b>');
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});
});
