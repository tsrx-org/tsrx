import {
	type Component,
	createComponent,
	createVaporApp,
	defineComponent,
	h,
	onBeforeUnmount,
	onDeactivated,
	onMounted,
	onScopeDispose,
	onUnmounted,
	ref,
	shallowRef,
	Suspense,
	template,
	VaporKeepAlive,
	VaporTeleport,
	watch,
	watchEffect,
} from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';

// What a `@try` body set up before it threw, or before a component in it
// threw, goes with the body: the @catch shows alone.

const log: string[] = [];
const n = ref(1);
const signal = ref(0);

function pick(): number {
	log.push('eval ' + n.value);
	if (n.value === 9) throw new Error('nine');
	return n.value;
}

function Counter(props: { label: string }) @{
	onUnmounted(() => log.push('unmount ' + props.label));
	log.push('mount ' + props.label);
	<i>{props.label}</i>
}

function Watcher() @{
	watch(signal, () => log.push('watch ' + signal.value), { flush: 'sync' });
	<u />
}

function html(selector: string): string | undefined {
	return container.querySelector(selector)?.innerHTML.replace(/<!--[^]*?-->/g, '');
}

function fail(message: string): never {
	throw new Error(message);
}

// A sibling throws as the body first renders.
function SiblingThrows() @{
	<div>
		@try {
			<section>
				<p>
					@switch (pick()) {
						@case 1: {
							<b>{'one'}</b>
						}
						@default: {
							<Counter label="other" />
						}
					}
				</p>
				<Watcher />
				<span>{fail('sibling')}</span>
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// The body's own `@switch` throws as it first renders; `reset` renders it again.
function SwitchThrows() @{
	<div>
		@try {
			<p class="body">
				@switch (pick()) {
					@case 1: {
						<b>{'one'}</b>
					}
					@default: {
						<Counter label="other" />
					}
				}
			</p>
		} @catch (err, reset) {
			<button class="caught" onClick={reset}>
				{String(err)}
			</button>
		}
	</div>
}

let open!: () => void;

const Slow = defineVaporComponent({
	setup() {
		log.push('slow setup');
		onUnmounted(() => log.push('slow unmounted'));
		return new Promise<void>((resolve) => (open = resolve)).then(() => {
			log.push('slow settled');
			return template('<i class="slow">slow</i>')();
		});
	},
});

// A component the pending `Suspense` waits for, then a throw, in one element.
function PendingThrows() @{
	<div>
		@try {
			<section>
				<Slow />
				<p>
					@switch (pick()) {
						@case 1: {
							<b>{'one'}</b>
						}
						@default: {
							<Counter label="other" />
						}
					}
				</p>
				<span>{fail('pending sibling')}</span>
			</section>
		} @pending {
			<s class="wait">{'wait'}</s>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

function ThrowsAsItUnmounts() @{
	onUnmounted(() => {
		throw new Error('cleanup');
	});
	<i />
}

// The dropped body's component unmounts with it, and Vue runs its unmount
// hook after the render: a teardown error, which goes on to the next @try.
function UnmountThrows() @{
	@try {
		<div>
			@try {
				<section>
					<ThrowsAsItUnmounts />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

const LegacyThrowsAsItUnmounts = defineComponent({
	setup() {
		onUnmounted(() => {
			throw new Error('vdom cleanup');
		});
		return () => h('i');
	},
});

// The same with a VDOM component, which Vue unmounts on its own schedule.
function VdomUnmountThrows() @{
	@try {
		<div>
			@try {
				<section>
					<LegacyThrowsAsItUnmounts />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

function ThrowsLaterAsItUnmounts() @{
	onUnmounted(async () => {
		await 0;
		throw new Error('async cleanup');
	});
	<i />
}

// An async unmount hook rejects after the flush that ran it.
function AsyncUnmountThrows() @{
	@try {
		<div>
			@try {
				<section>
					<ThrowsLaterAsItUnmounts />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

function RejectsAtOnce() @{
	watchEffect(() => Promise.reject(new Error('early')));
	<i />
}

// An async effect of the dropped body that has already failed by the time
// the flush after the drop runs: the body's, as before.
function EarlyRejection() @{
	@try {
		<div>
			@try {
				<section>
					<RejectsAtOnce />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

let reject_late!: (error: Error) => void;

function RejectsLater() @{
	watchEffect(async () => {
		await new Promise((_resolve, reject) => (reject_late = reject));
	});
	<i />
}

// An async effect of the dropped body that fails after its teardown: the
// body's, as before.
function LateRejection() @{
	@try {
		<div>
			@try {
				<section>
					<RejectsLater />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

const with_child = ref(false);

// `reset` renders the body again beside @pending, through the boundary in the
// Suspense, whose twin around it must let the teardown error go on too.
function TwinUnmountThrows() @{
	@try {
		<div>
			@try {
				<section>
					@if (with_child.value) {
						<ThrowsAsItUnmounts />
					}
					<span>{fail('twin body')}</span>
				</section>
			} @pending {
				<s>{'wait'}</s>
			} @catch (err, reset) {
				<button
					class="inner"
					onClick={() => {
						with_child.value = true;
						reset();
					}}
				>
					{String(err)}
				</button>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

// Sets up in onMounted and tears down in onUnmounted, as a chart or an
// observer does: the dropped body unmounts it only after it mounted.
function Paired() @{
	let handle: { stop(): void } | undefined;
	onMounted(() => {
		log.push('mount paired');
		handle = { stop: () => log.push('stop paired') };
	});
	onUnmounted(() => {
		log.push('unmount paired');
		handle!.stop();
	});
	<i />
}

function PairedDropped() @{
	@try {
		<div>
			@try {
				<section>
					<Paired />
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err, reset) {
				<button class="inner" onClick={reset}>
					{String(err)}
				</button>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

function DeactivateThrows() @{
	onDeactivated(() => {
		throw new Error('deactivate');
	});
	<i />
}

// A KeepAlive in the dropped body deactivates its cached child rather than
// unmounting it: what that throws is a teardown error too.
function KeepAliveDropped() @{
	@try {
		<div>
			@try {
				<section>
					<VaporKeepAlive>
						<DeactivateThrows />
					</VaporKeepAlive>
					<span>{fail('inner body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

// A Teleport mounts its children in the flush after the render, and they run
// their mounted hooks after that: they too unmount only after they mounted.
function PairedTeleportDropped() @{
	<div>
		@try {
			<section>
				<VaporTeleport to="#paired-target">
					<Paired />
				</VaporTeleport>
				<span>{fail('teleport body')}</span>
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// What the dropped body teleported leaves the target with it.
function TeleportDropped() @{
	<div>
		@try {
			<section>
				<VaporTeleport to="#drop-target">
					<i class="teleported">{'tele ' + n.value}</i>
				</VaporTeleport>
				<span>{fail('teleport body')}</span>
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

const opens: Array<() => void> = [];
const open_slow: Record<string, () => void> = {};

// An async setup, with the hooks of `Paired`, or (`paired` false) hooks
// that don't rely on each other.
function slow_paired(label: string, paired = true) {
	return defineVaporComponent({
		setup() {
			let handle: { stop(): void } | undefined;
			onMounted(() => {
				log.push('mount ' + label);
				handle = { stop: () => log.push('stop ' + label) };
			});
			onUnmounted(() => {
				log.push('unmount ' + label);
				if (paired) handle!.stop();
			});
			log.push('setup ' + label);
			return new Promise<void>((resolve) => {
				opens.push(resolve);
				open_slow[label] = resolve;
			}).then(() => template('<i class="slow"></i>')());
		},
	});
}

const SlowA = slow_paired('a');
const SlowB = slow_paired('b');

function HoldsSlowB() @{
	<p>
		<SlowB />
	</p>
}

function ResolvedDrop() @{
	<div>
		@try {
			<section>
				<SlowA />
				<HoldsSlowB />
				<span>{fail('resolved body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

// The Suspense has resolved by the time the body renders, so it doesn't wait
// for the async components in it: Vue mounts each once its setup settles.
function ResolvedSuspenseDrop() @{
	@try {
		<article>
			@try {
				<main>
					@if (with_child.value) {
						<ResolvedDrop />
					} @else {
						<i>{'none'}</i>
					}
				</main>
			} @pending {
				<s>{'wait'}</s>
			}
		</article>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

const SlowNp = slow_paired('np');

function HoldsSlowNp() @{
	<p>
		<SlowNp />
	</p>
}

// A component of the body with a @pending of its own, which still waits as
// the body stops.
function WaitsInside() @{
	<div>
		@try {
			<HoldsSlowNp />
		} @pending {
			<s class="inner-wait">{'inner wait'}</s>
		}
	</div>
}

function NestedPendingDrop() @{
	@try {
		<div>
			@try {
				<section>
					<WaitsInside />
					<span>{fail('nested pending body')}</span>
				</section>
			} @catch (err) {
				<b class="inner">{String(err)}</b>
			}
		</div>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}

function ThrowsBeforeUnmount() @{
	onBeforeUnmount(() => {
		throw new Error('before unmount');
	});
	<i />
}

// Both bodies are dropped in one render. The outer one stops the inner one
// with its own: what that throws goes on past both, and the outer @catch
// keeps the error it caught.
function BothDropped() @{
	<div>
		@try {
			<section>
				@try {
					<p>
						<ThrowsBeforeUnmount />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

const SlowE = slow_paired('e', false);
const SlowC = slow_paired('c', false);
const SlowD = slow_paired('d', false);
const late = ref(false);

function RoundDrop() @{
	<div>
		@try {
			<section>
				<SlowE />
				<Watcher />
				<p>
					@if (late.value) {
						<SlowC />
					}
				</p>
				<span>{fail('round body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

function RoundFirst() @{
	<main>
		@if (with_child.value) {
			<RoundDrop />
		} @else {
			<i>{'none'}</i>
		}
	</main>
}

function RoundNext() @{
	<p class="next">
		<SlowD />
	</p>
}

const round_branch = shallowRef<Component>(RoundFirst);

// A Suspense whose content changes, so that it waits again, for the next
// branch and for what appears in the branch it still shows.
const RoundHost = defineComponent({
	setup() {
		return () =>
			h(Suspense, null, {
				default: () => h(round_branch.value),
				fallback: () => h('s', { class: 'wait' }, 'wait'),
			});
	},
});

function RoundApp() @{
	<RoundHost />
}

const SlowF = slow_paired('f', false);

// The outer body waits for `SlowF` before it stops; the @try in its @catch
// drops its own body meanwhile, which isn't part of the outer body.
function FallbackDrop() @{
	<div>
		@try {
			<section>
				<SlowF />
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<div class="outer">
				@try {
					<p>
						<Watcher />
						<span>{fail('fallback body')}</span>
					</p>
				} @catch (inner) {
					<b class="inner">{String(err) + ' / ' + String(inner)}</b>
				}
			</div>
		}
	</div>
}

function ResolvedFallbackDrop() @{
	<article>
		@try {
			<main>
				@if (with_child.value) {
					<FallbackDrop />
				} @else {
					<i>{'none'}</i>
				}
			</main>
		} @pending {
			<s>{'wait'}</s>
		}
	</article>
}

// An async component whose own async child appears only once it settles.
const SlowJ = slow_paired('j');
const SlowI = defineVaporComponent({
	setup() {
		onMounted(() => log.push('mount i'));
		onUnmounted(() => log.push('unmount i'));
		log.push('setup i');
		// Settled to a render function, which Vue runs as the component renders.
		return new Promise<void>((resolve) => (open_slow.i = resolve)).then(
			() => () => createComponent(SlowJ),
		);
	},
});

function ChainDrop() @{
	<div>
		@try {
			<section>
				<SlowI />
				<span>{fail('chain body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

function ResolvedChainDrop() @{
	<article>
		@try {
			<main>
				@if (with_child.value) {
					<ChainDrop />
				} @else {
					<i>{'none'}</i>
				}
			</main>
		} @pending {
			<s>{'wait'}</s>
		}
	</article>
}

const SlowG = slow_paired('g');
const SlowH = slow_paired('h');
const appear = ref(false);

// `SlowH` appears in the dropped body while its stop waits for `SlowG`.
function WindowDrop() @{
	<div>
		@try {
			<section>
				<SlowG />
				<p>
					@if (appear.value) {
						<SlowH />
					}
				</p>
				<span>{fail('window body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

function ResolvedWindowDrop() @{
	<article>
		@try {
			<main>
				@if (with_child.value) {
					<WindowDrop />
				} @else {
					<i>{'none'}</i>
				}
			</main>
		} @pending {
			<s>{'wait'}</s>
		}
	</article>
}

function ThrowsAsItDisposes() @{
	onScopeDispose(() => {
		throw new Error('dispose');
	});
	<i />
}

// The outer body's stop ends at the cleanup that throws, before it reaches
// the inner boundary: the inner body stops on its own.
function OuterCleanupThrows() @{
	<div>
		@try {
			<section>
				<ThrowsAsItDisposes />
				@try {
					<p>
						<Watcher />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

const SlowK = slow_paired('k', false);

// The inner body stops while the outer one waits for `SlowK`, and Vue runs
// the inner component's throwing `onUnmounted` before the outer body stops.
function WaitingOuterUnmountThrows() @{
	<div>
		@try {
			<section>
				<SlowK />
				@try {
					<p>
						<ThrowsAsItUnmounts />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

function ResolvedWaitingOuter() @{
	<article>
		@try {
			<main>
				@if (with_child.value) {
					<WaitingOuterUnmountThrows />
				} @else {
					<i>{'none'}</i>
				}
			</main>
		} @pending {
			<s>{'wait'}</s>
		}
	</article>
}

// A cleanup in the inner body throws as the inner boundary stops it, which
// Vue doesn't report as an unmount hook's error.
function BothDroppedDispose() @{
	<div>
		@try {
			<section>
				@try {
					<p>
						<ThrowsAsItDisposes />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

const SlowL = slow_paired('l', false);
const SlowM = slow_paired('m', false);
const keep_slow = ref(true);

// The @catch mounts an async component; the body has none to wait for.
function FallbackAsync() @{
	<div>
		@try {
			<section>
				<Watcher />
				<span>{fail('body')}</span>
			</section>
		} @catch (err) {
			<p>
				<b class="inner">{String(err)}</b>
				<SlowL />
			</p>
		}
	</div>
}

// The body's own `@if` removes its async component while the stop waits.
function BodyRemovesAsync() @{
	<div>
		@try {
			<section>
				<Watcher />
				<p>
					@if (keep_slow.value) {
						<SlowM />
					}
				</p>
				<span>{fail('body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

function resolved(Body: Component) {
	return function Resolved() @{
		<article>
			@try {
				<main>
					@if (with_child.value) {
						<Body />
					} @else {
						<i>{'none'}</i>
					}
				</main>
			} @pending {
				<s>{'wait'}</s>
			}
		</article>
	};
}

const ResolvedFallbackAsync = resolved(FallbackAsync);

const SlowRoot = slow_paired('root', false);

// The @catch is an async component: Vue registers it with the Suspense as it
// inserts the @catch, once the @catch has rendered.
function FallbackRootAsync() @{
	<div>
		@try {
			<section>
				<Watcher />
				<span>{fail('body')}</span>
			</section>
		} @catch (err) {
			<SlowRoot />
		}
	</div>
}

const ResolvedFallbackRootAsync = resolved(FallbackRootAsync);

const twin_go = ref(false);

// A @try with @pending and @catch (a boundary on each side of the Suspense,
// sharing the @catch): one render drops its body and the inner body in it.
function TwinDropsInner() @{
	@try {
		const dropping = twin_go.value;
		<section>
			@if (dropping) {
				@try {
					<p>
						<ThrowsAsItDisposes />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
			}
			<span>{dropping ? fail('outer body') : 'ok'}</span>
		</section>
	} @pending {
		<s>{'wait'}</s>
	} @catch (err) {
		<b class="outer">{String(err)}</b>
	}
}
const ResolvedBodyRemovesAsync = resolved(BodyRemovesAsync);

function ThrowsOnSignal() @{
	watch(
		signal,
		() => {
			throw new Error('effect');
		},
		{ flush: 'sync' },
	);
	<i />
}

function SignalsBeforeUnmount() @{
	onBeforeUnmount(() => {
		signal.value++;
	});
	<i />
}

// Stopping the inner body sets off a watcher of the outer body, which throws:
// an error of the outer body, not a teardown error.
function InnerStopSetsOff() @{
	<div>
		@try {
			<section>
				<ThrowsOnSignal />
				@try {
					<p>
						<SignalsBeforeUnmount />
						<span>{fail('inner body')}</span>
					</p>
				} @catch (err) {
					<b class="inner">{String(err)}</b>
				}
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

const SlowN = slow_paired('n', false);

// The inner @try is in a Teleport of the outer body, so it renders in the
// flush after the outer render, and stops while the outer body waits.
function TeleportedInnerDrop() @{
	<div>
		@try {
			<section>
				<SlowN />
				<VaporTeleport to="#inner-target">
					@try {
						<p>
							<ThrowsBeforeUnmount />
							<span>{fail('inner body')}</span>
						</p>
					} @catch (err) {
						<b class="inner">{String(err)}</b>
					}
				</VaporTeleport>
				<span>{fail('outer body')}</span>
			</section>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
	</div>
}

const ResolvedTeleportedInnerDrop = resolved(TeleportedInnerDrop);

const SlowQ = slow_paired('q', false);

// The @catch has a @pending of its own, which waits for `SlowQ`; the body
// has nothing to wait for.
function FallbackPending() @{
	<div>
		@try {
			<section>
				<Watcher />
				<span>{fail('body')}</span>
			</section>
		} @catch (err) {
			<div class="inner">
				@try {
					<p>
						<SlowQ />
					</p>
				} @pending {
					<s class="catch-wait">{'catch wait'}</s>
				}
			</div>
		}
	</div>
}

const SlowR = slow_paired('r');
const SlowS = slow_paired('s', false);
const keep_s = ref(true);

// `SlowR` settles in the same turn as the body's own `@if` removes `SlowS`.
function SettleAndRemove() @{
	<div>
		@try {
			<section>
				<SlowR />
				<p>
					@if (keep_s.value) {
						<SlowS />
					}
				</p>
				<span>{fail('race body')}</span>
			</section>
		} @catch (err) {
			<b class="inner">{String(err)}</b>
		}
	</div>
}

const ResolvedSettleAndRemove = resolved(SettleAndRemove);

const ready = ref(false);

// The dropped body's own watcher releases the component the Suspense waits for.
function PendingWatcherThrows() @{
	<div>
		@try {
			watch(ready, () => open(), { flush: 'sync' });
			<section>
				<Slow />
				<span>{fail('watched sibling')}</span>
			</section>
		} @pending {
			<s class="wait">{'wait'}</s>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

async function settle() {
	await flush();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await flush();
}

describe('tsrx-vue a @try body dropped for its @catch', () => {
	let handled: string[];
	let app: ReturnType<typeof createVaporApp> | null;

	function start(component: unknown) {
		handled = [];
		app = createVaporApp(component as Parameters<typeof createVaporApp>[0]);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
	}

	beforeEach(() => {
		log.length = 0;
		n.value = 1;
		signal.value = 0;
		ready.value = false;
		with_child.value = false;
		opens.length = 0;
		late.value = false;
		appear.value = false;
		keep_slow.value = true;
		keep_s.value = true;
		twin_go.value = false;
		round_branch.value = RoundFirst;
		app = null;
	});

	afterEach(() => {
		app?.unmount();
	});

	it('stops what the body set up before a sibling threw', async () => {
		start(SiblingThrows);
		await flush();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: sibling');
		expect(log).toEqual(['eval 1']);
		log.length = 0;

		n.value = 2;
		await flush();
		signal.value++;
		await flush();
		n.value = 9;
		await flush();
		expect(log).toEqual([]);
		expect(html('div')).toBe('<b class="caught">Error: sibling</b>');
		expect(handled).toEqual([]);
	});

	it("stops the body's own @switch after it threw, until reset renders it again", async () => {
		n.value = 9;
		start(SwitchThrows);
		await flush();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: nine');
		log.length = 0;

		n.value = 2;
		await flush();
		n.value = 9;
		await flush();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);

		n.value = 2;
		(container.querySelector('.caught') as HTMLElement).click();
		await flush();
		expect(html('.body')).toBe('<i>other</i>');
		expect(log).toEqual(['eval 2', 'mount other']);
		log.length = 0;
		n.value = 1;
		await flush();
		expect(html('.body')).toBe('<b>one</b>');
		expect(log).toEqual(['eval 1', 'unmount other']);
		expect(handled).toEqual([]);
	});

	it('mounts a component of the dropped body before it unmounts it', async () => {
		start(PairedDropped);
		await flush();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: inner body');
		expect(container.querySelector('.outer')).toBeNull();
		expect(log).toEqual(['mount paired', 'unmount paired', 'stop paired']);
		expect(handled).toEqual([]);
	});

	it('mounts a teleported component of the dropped body before it unmounts it', async () => {
		const target = document.createElement('div');
		target.id = 'paired-target';
		document.body.append(target);
		try {
			start(PairedTeleportDropped);
			await settle();
			expect(container.querySelector('.caught')?.textContent).toBe('Error: teleport body');
			expect(log).toEqual(['mount paired', 'unmount paired', 'stop paired']);
			expect(target.innerHTML.replace(/<!--[^]*?-->/g, '')).toBe('');
			expect(handled).toEqual([]);
		} finally {
			app?.unmount();
			app = null;
			target.remove();
		}
	});

	it('mounts an async component of the dropped body under a resolved Suspense before it unmounts it', async () => {
		start(ResolvedSuspenseDrop);
		await settle();
		with_child.value = true;
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: resolved body');
		expect(log).toEqual(['setup a', 'setup b']);
		log.length = 0;

		for (const open of opens.splice(0)) open();
		await settle();
		expect(log).toEqual(['mount a', 'mount b', 'unmount a', 'stop a', 'unmount b', 'stop b']);
		expect(container.querySelector('.inner')?.textContent).toBe('Error: resolved body');
		expect(container.querySelector('.outer')).toBeNull();
		expect(handled).toEqual([]);
	});

	it('waits for a @pending of the dropped body before it unmounts what that waits for', async () => {
		start(NestedPendingDrop);
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: nested pending body');
		expect(log).toEqual(['setup np']);
		log.length = 0;

		open_slow.np();
		await settle();
		expect(log).toEqual(['mount np', 'unmount np', 'stop np']);
		expect(container.querySelector('.inner')?.textContent).toBe('Error: nested pending body');
		expect(container.querySelector('.outer')).toBeNull();
		expect(handled).toEqual([]);
	});

	// Stopping the body then would unmount `SlowC`, which the Suspense counts
	// in its new round and then never counts down.
	// The Suspense waits again by the time `SlowE` settles: the body stays
	// until the Suspense resolves and removes it, as under any pending Suspense.
	it('leaves the dropped body to its Suspense once that waits again', async () => {
		start(RoundApp);
		await settle();
		with_child.value = true;
		await settle();
		round_branch.value = RoundNext;
		await settle();
		open_slow.e();
		await settle();
		signal.value++;
		await settle();
		expect(log).toEqual(['setup e', 'setup d', 'watch 1']);
		open_slow.d();
		await settle();
		expect(container.querySelector('.next')).not.toBeNull();
		expect(handled).toEqual([]);
	});

	it('keeps the dropped body when its Suspense waits again before the stop', async () => {
		start(RoundApp);
		await settle();
		with_child.value = true;
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: round body');

		// The stop waits for `SlowE`; meanwhile the Suspense starts another round.
		round_branch.value = RoundNext;
		await settle();
		late.value = true;
		await settle();
		open_slow.e();
		await settle();
		open_slow.c();
		open_slow.d();
		await settle();
		expect(container.querySelector('.next')).not.toBeNull();
		expect(container.querySelector('.wait')).toBeNull();
		expect(handled).toEqual([]);
	});

	it('stops a body dropped in the @catch while the outer body waits for an async setup', async () => {
		start(ResolvedFallbackDrop);
		await settle();
		with_child.value = true;
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe(
			'Error: outer body / Error: fallback body',
		);
		log.length = 0;
		signal.value++;
		await settle();
		expect(log).toEqual([]);
		open_slow.f();
		await settle();
		expect(log).toEqual(['mount f', 'unmount f']);
		expect(handled).toEqual([]);
	});

	it('waits for the async child an async component of the dropped body renders', async () => {
		start(ResolvedChainDrop);
		await settle();
		with_child.value = true;
		await settle();
		open_slow.i();
		await settle();
		expect(log).toEqual(['setup i', 'setup j', 'mount i']);
		log.length = 0;
		open_slow.j();
		await settle();
		expect(log).toEqual(['mount j', 'unmount j', 'stop j', 'unmount i']);
		expect(handled).toEqual([]);
	});

	it('waits for an async component the dropped body mounts while its stop waits', async () => {
		start(ResolvedWindowDrop);
		await settle();
		with_child.value = true;
		await settle();
		appear.value = true;
		await settle();
		expect(log).toEqual(['setup g', 'setup h']);
		log.length = 0;
		open_slow.g();
		await settle();
		expect(log).toEqual(['mount g']);
		log.length = 0;
		open_slow.h();
		await settle();
		expect(log).toEqual(['mount h', 'unmount h', 'stop h', 'unmount g', 'stop g']);
		expect(container.querySelector('.inner')?.textContent).toBe('Error: window body');
		expect(handled).toEqual([]);
	});

	it("doesn't wait for an async component of the @catch to stop the body", async () => {
		start(ResolvedFallbackAsync);
		await settle();
		with_child.value = true;
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: body');
		log.length = 0;
		signal.value++;
		await settle();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);
	});

	it('mounts an async component that settles as the body removes another before it stops', async () => {
		start(ResolvedSettleAndRemove);
		await settle();
		with_child.value = true;
		await settle();
		expect(log).toEqual(['setup r', 'setup s']);
		log.length = 0;
		open_slow.r();
		keep_s.value = false;
		await settle();
		expect(log).toEqual(['unmount s', 'mount r', 'unmount r', 'stop r']);
		expect(handled).toEqual([]);
	});

	it("doesn't wait for a @pending of the @catch to stop the body", async () => {
		start(FallbackPending);
		await settle();
		expect(container.querySelector('.catch-wait')?.textContent).toBe('catch wait');
		expect(log).toEqual(['setup q']);
		log.length = 0;
		signal.value++;
		await settle();
		expect(log).toEqual([]);
		open_slow.q();
		await settle();
		expect(log).toEqual(['mount q']);
		expect(handled).toEqual([]);
	});

	it("doesn't wait for an async component at the root of the @catch to stop the body", async () => {
		start(ResolvedFallbackRootAsync);
		await settle();
		with_child.value = true;
		await settle();
		expect(log).toEqual(['setup root']);
		log.length = 0;
		signal.value++;
		await settle();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);
	});

	it('passes on what a cleanup throws as a dropped body inside a @try with @pending and @catch stops', async () => {
		start(TwinDropsInner);
		await settle();
		twin_go.value = true;
		await settle();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(handled).toEqual(['Error: dispose']);
	});

	it('stops the body once its own @if removed the async component the stop waited for', async () => {
		start(ResolvedBodyRemovesAsync);
		await settle();
		with_child.value = true;
		await settle();
		keep_slow.value = false;
		await settle();
		expect(log).toEqual(['setup m', 'unmount m']);
		log.length = 0;
		signal.value++;
		await settle();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);
	});

	it('takes what the dropped body teleported out of the target', async () => {
		const target = document.createElement('div');
		target.id = 'drop-target';
		document.body.append(target);
		try {
			start(TeleportDropped);
			await flush();
			expect(container.querySelector('.caught')?.textContent).toBe('Error: teleport body');
			expect(target.querySelector('.teleported')).toBeNull();
			n.value = 2;
			await flush();
			expect(target.querySelector('.teleported')).toBeNull();
			expect(handled).toEqual([]);
		} finally {
			app?.unmount();
			app = null;
			target.remove();
		}
	});

	it('passes on what a KeepAlive child of the dropped body throws as it deactivates', async () => {
		start(KeepAliveDropped);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: deactivate');
		expect(handled).toEqual([]);
	});

	it('passes on what a component of the dropped body throws as it unmounts', async () => {
		start(UnmountThrows);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: cleanup');
		expect(container.querySelector('.inner')).toBeNull();
		expect(handled).toEqual([]);
	});

	it('stops a dropped body inside another dropped body with the outer one', async () => {
		start(BothDropped);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(handled).toEqual(['Error: before unmount']);
	});

	it('passes on what a cleanup throws as a dropped body inside another one stops', async () => {
		start(BothDroppedDispose);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(handled).toEqual(['Error: dispose']);
	});

	it('stops a dropped body inside another dropped body whose stop throws first', async () => {
		start(OuterCleanupThrows);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(handled).toEqual(['Error: dispose']);
		log.length = 0;
		signal.value++;
		await flush();
		expect(log).toEqual([]);
	});

	it('passes on what the inner body throws as it unmounts while the outer body waits', async () => {
		start(ResolvedWaitingOuter);
		await settle();
		with_child.value = true;
		await settle();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(handled).toEqual(['Error: cleanup']);
		open_slow.k();
		await settle();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
		expect(log).toEqual(['setup k', 'mount k', 'unmount k']);
	});

	it('keeps in the outer @catch what a watcher of the outer body throws as the inner body stops', async () => {
		start(InnerStopSetsOff);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: effect');
		expect(handled).toEqual([]);
	});

	it('passes on what a teleported inner body throws as it stops while the outer body waits', async () => {
		const target = document.createElement('div');
		target.id = 'inner-target';
		document.body.append(target);
		try {
			start(ResolvedTeleportedInnerDrop);
			await settle();
			with_child.value = true;
			await settle();
			expect(container.querySelector('.outer')?.textContent).toBe('Error: outer body');
			expect(handled).toEqual(['Error: before unmount']);
		} finally {
			app?.unmount();
			app = null;
			target.remove();
		}
	});

	it('passes on what a VDOM component of the dropped body throws as it unmounts', async () => {
		start(VdomUnmountThrows);
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: vdom cleanup');
		expect(handled).toEqual([]);
	});

	it('passes on what an async unmount hook of the dropped body rejects with', async () => {
		start(AsyncUnmountThrows);
		await settle();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: async cleanup');
		expect(handled).toEqual([]);
	});

	it('keeps what an async effect of the dropped body rejects with at once in its @catch', async () => {
		start(EarlyRejection);
		await settle();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: early');
		expect(container.querySelector('.outer')).toBeNull();
		expect(handled).toEqual([]);
	});

	it('keeps what an async effect of the dropped body throws later in its @catch', async () => {
		start(LateRejection);
		await flush();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: inner body');
		reject_late(new Error('late'));
		await flush();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: late');
		expect(container.querySelector('.outer')).toBeNull();
		expect(handled).toEqual([]);
	});

	it('passes on an unmount error of a body that reset rendered beside @pending', async () => {
		start(TwinUnmountThrows);
		await flush();
		expect(container.querySelector('.inner')?.textContent).toBe('Error: twin body');
		(container.querySelector('.inner') as HTMLElement).click();
		await flush();
		expect(container.querySelector('.outer')?.textContent).toBe('Error: cleanup');
		expect(handled).toEqual([]);
	});

	// Stopping the body would unmount `Slow`, which the Suspense then never
	// counts down: under a pending Suspense the body runs on, as before, and
	// goes when the boundary does.
	it('lets a pending Suspense count down a component of the dropped body', async () => {
		start(PendingThrows);
		await flush();
		expect(container.querySelector('.wait')?.textContent).toBe('wait');
		expect(log).toEqual(['slow setup', 'eval 1']);

		open();
		await settle();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: pending sibling');
		expect(container.querySelector('.slow')).toBeNull();
		expect(handled).toEqual([]);
	});

	// Pausing the body would stop the watcher that `Slow` waits for.
	it("keeps an effect of the dropped body that a pending Suspense's component waits for", async () => {
		start(PendingWatcherThrows);
		await flush();
		expect(container.querySelector('.wait')?.textContent).toBe('wait');

		ready.value = true;
		await settle();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: watched sibling');
		expect(handled).toEqual([]);
	});
});
