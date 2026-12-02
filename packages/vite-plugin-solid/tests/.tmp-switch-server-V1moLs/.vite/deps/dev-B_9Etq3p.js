//#region node_modules/.pnpm/@solidjs+signals@2.0.0-rc.3/node_modules/@solidjs/signals/dist/dev.js
/**
* Thrown by a tracked read whose value is currently pending (an async memo /
* `createSignal(asyncFn)` / projection / store derivation that hasn't settled
* yet). Surfacing through the reactive graph is what suspends the consumer
* scope — the nearest enclosing `<Loading>` boundary catches the throw and
* renders its fallback until the source resolves.
*
* App code rarely catches this directly; `<Loading>` is the canonical
* handler. The error type is exposed for advanced cases — e.g. interop layers
* that bridge Solid's pending-throw protocol to a different async strategy,
* or tests that want to assert on the suspension shape.
*
* @example
* ```ts
* // Advanced: distinguish "not ready yet" from a real error in custom
* // boundary plumbing. App code should rely on `<Loading>` / `<Errored>`.
* try {
*   const value = readReactiveSource();
* } catch (err) {
*   if (err instanceof NotReadyError) throw err; // re-throw to suspend
*   reportError(err);
* }
* ```
*/
var NotReadyError = class extends Error {
	source;
	constructor(source) {
		super();
		this.source = source;
	}
};
var StatusError = class extends Error {
	source;
	constructor(source, original) {
		super(original instanceof Error ? original.message : String(original), { cause: original });
		this.source = source;
	}
};
/** Return the user's error from an internal status wrapper. */
function unwrapStatusError(error) {
	return error instanceof StatusError ? error.cause : error;
}
var NoOwnerError = class extends Error {
	constructor() {
		super("Context can only be accessed under a reactive root.");
	}
};
var ContextNotFoundError = class extends Error {
	constructor() {
		super("Context must either be created with a default value or a value must be provided before accessing it.");
	}
};
var REACTIVE_NONE = 0;
var REACTIVE_CHECK = 1;
var REACTIVE_DIRTY = 2;
var REACTIVE_RECOMPUTING_DEPS = 4;
var REACTIVE_IN_HEAP = 8;
var REACTIVE_IN_HEAP_HEIGHT = 16;
var REACTIVE_ZOMBIE = 32;
var REACTIVE_DISPOSED = 64;
var REACTIVE_OPTIMISTIC_DIRTY = 128;
var REACTIVE_SNAPSHOT_STALE = 256;
var REACTIVE_LAZY = 512;
var REACTIVE_MANUAL_WRITE = 1024;
/**
* The pending recompute is a re-ask of the same question: `refresh()` dirtied
* the node while no tracked input changed value. Cleared whenever a real
* value-change notification arrives (`insertSubs`), and consumed by
* `recompute` into the node's `_reask` classification — a quiet (re-ask)
* pending window does not read as pending (question-scoped pending model).
*/
var REACTIVE_REASK = 2048;
/**
* A dependency write landed while this subscriber was mid-recompute — a
* nested pull committed beneath one of its reads (#3037). The heap refuses
* RECOMPUTING nodes, so recompute's tail consumes this latch and reschedules:
* values the pass read before the nested commit are stale. Only set for
* links validated this pass (gen-current): a write to an untouched link is
* either re-read later in the pass (fresh) or trimmed with it (not a dep).
*/
var REACTIVE_MISSED_WAKE = 4096;
var CONFIG_OWNED_WRITE = 1;
var CONFIG_NO_SNAPSHOT = 2;
var CONFIG_TRANSPARENT = 4;
var CONFIG_IN_SNAPSHOT_SCOPE = 8;
var CONFIG_CHILDREN_FORBIDDEN = 16;
var CONFIG_AUTO_DISPOSE = 32;
var CONFIG_SYNC = 64;
var CONFIG_OPTIMISTIC = 128;
var CONFIG_HAS_COMPANIONS = 256;
var CONFIG_HAS_SNAPSHOT = 512;
var CONFIG_HAS_LANE = 1024;
/** Set on a FIREWALL computed when any of its child signals creates an
* isPending()/latest() companion. Gates the post-recompute child-companion
* walk (#3038): a store computed's `_child` chain holds one node per
* materialized leaf, so walking it unconditionally makes every update cost
* O(all leaves ever read). Sticky — set at companion creation, never
* cleared; sync-only apps never set it and never pay the walk. */
var CONFIG_CHILD_COMPANIONS = 2048;
/** Set on a computed when its first firewall child signal is installed
* (projection machinery). Gates markNode's firewall-children walk with one
* masked read of the always-present _config — the walk's old `_child` read
* moved into the cold extension (§12), and an unconditional `_x` deref per
* marked node measurably taxed the propagation hot path (diamond -22%). */
var CONFIG_FW_CHILDREN = 4096;
var STATUS_PENDING = 1;
var STATUS_ERROR = 2;
var STATUS_UNINITIALIZED = 4;
var EFFECT_RENDER = 1;
var EFFECT_USER = 2;
var EFFECT_TRACKED = 3;
var NOT_PENDING = {};
var NO_SNAPSHOT = {};
/**
* Stand-in stored in `_overrideValue` for an optimistic write of literal
* `undefined` (#2898). The slot doubles as the optimistic-node brand
* (`undefined` = not optimistic, `NOT_PENDING` = at rest), so the raw value
* would erase the node's optimistic identity: the write turns invisible and
* follow-up writes route off the optimistic path and commit permanently.
* Same shape as NO_SNAPSHOT. Sites that surface the override VALUE unwrap
* via `visibleOverrideValue`; slot identity tests stay raw.
*/
var OVERRIDE_UNDEFINED = {};
/** Unwrap an active override's stored value for surfacing to readers (#2898). */
function unwrapOverride(v) {
	return v === OVERRIDE_UNDEFINED ? void 0 : v;
}
var STORE_SNAPSHOT_PROPS = "sp";
var SUPPORTS_PROXY = typeof Proxy === "function";
var defaultContext = {};
/**
* Brand symbol used by `Refreshable<T>` values (projection stores, async
* memos) to expose their underlying computation to `refresh()`. Not part of
* the user-facing API.
*
* @internal
*/
var $REFRESH = Symbol("refresh");
var attrHooks = null;
function setAttributionHooks(hooks) {
	attrHooks = hooks;
}
var changeSeq = 0;
var runSeq = 0;
var defaultOptions = {
	log: true,
	stacks: false,
	historyLimit: 200,
	hotRuns: {
		count: 120,
		windowMs: 1e3
	},
	wideDeps: 30,
	hotTime: {
		budgetMs: 8,
		windowMs: 1e3
	},
	unstableMemos: 4,
	wideWrites: 250
};
var options = { ...defaultOptions };
var listeners = /* @__PURE__ */ new Set();
var history = [];
var now = typeof performance !== "undefined" ? () => performance.now() : () => Date.now();
var frames = [];
var scopeCosts = /* @__PURE__ */ new Map();
var writeCosts = /* @__PURE__ */ new Map();
function rootsOf(causes, out) {
	for (const c of causes) if (c.kind === "derived" && c.causes && c.causes.length > 0) rootsOf(c.causes, out);
	else out.add(c.name);
}
function recordCosts(event) {
	let scope = scopeCosts.get(event.node);
	if (scope === void 0) {
		scope = {
			name: event.nodeName,
			kind: event.nodeKind,
			runs: 0,
			selfMs: 0,
			wastedMs: 0,
			overlayMs: 0
		};
		scopeCosts.set(event.node, scope);
	}
	scope.runs++;
	scope.selfMs += event.selfMs;
	if (event.phase !== "plain") scope.overlayMs += event.selfMs;
	else if (!event.changed && !event.held) scope.wastedMs += event.selfMs;
	const roots = /* @__PURE__ */ new Set();
	rootsOf(event.causes, roots);
	for (const name of roots) {
		let write = writeCosts.get(name);
		if (write === void 0) writeCosts.set(name, write = {
			name,
			runs: 0,
			downstreamMs: 0
		});
		write.runs++;
		write.downstreamMs += event.selfMs;
	}
}
function nodeName(node) {
	return node._name ?? "anonymous";
}
function preview(v) {
	if (v === null) return "null";
	switch (typeof v) {
		case "undefined": return "undefined";
		case "string": return JSON.stringify(v.length > 40 ? v.slice(0, 40) + "…" : v);
		case "number":
		case "boolean":
		case "bigint": return String(v);
		case "function": return "[function]";
		case "symbol": return v.toString();
		default: return Array.isArray(v) ? `Array(${v.length})` : `[${v.constructor?.name ?? "object"}]`;
	}
}
function captureStack() {
	if (!options.stacks) return void 0;
	return ((/* @__PURE__ */ new Error()).stack?.split("\n") ?? []).slice(1).filter((line) => !/(?:^|[/\\])(?:packages[/\\])?signals[/\\](src|dist)[/\\]/.test(line)).slice(0, 3).map((line) => line.trim());
}
/** Sentinel for "no value transition to record" (refresh() stamps). */
var NO_VALUES = Symbol("no-values");
/** Record a root change (setSignal / refresh / async landing) on the node. */
/**
* Written-fan-out warning — the write-time complement of the always-on
* HUGE_FAN_OUT link-time warning (see dev.ts). Static fan-out that never
* writes is harmless; a committed root invalidation reaching hundreds of
* subscribers re-runs all of them this flush. Uses the dev-maintained
* `_subCount` from the graph-size diagnostics — no core sites touched.
* Once per node; re-warns only when the subscriber count has doubled since
* the last warning, so it cannot spam alongside HUGE_FAN_OUT's own
* 2000-and-up milestones.
*/
function checkWideWrite(node, kind) {
	const limit = options.wideWrites;
	if (typeof limit !== "number") return;
	const subs = node._subCount ?? 0;
	const attributed = node;
	if (subs < limit || subs < (attributed._devWideWriteWarnedAt ?? 0) * 2) return;
	attributed._devWideWriteWarnedAt = subs;
	const message = `[WIDE_WRITE] ${kind === "refresh" ? "refresh of" : kind === "async" ? "async landing on" : "write to"} "${nodeName(node)}" reached ${subs} subscribers — every one re-runs this flush. If consumers ask keyed questions of this value (for example every row comparing against one selected id), invert with createSelector or createProjection so only the keys whose answer flipped update.`;
	emitDiagnostic({
		code: "WIDE_WRITE",
		kind: "perf",
		severity: "warn",
		message,
		nodeName: nodeName(node),
		data: {
			subscribers: subs,
			write: kind
		}
	});
	console.warn(message);
}
function stampWrite(node, kind, prev = NO_VALUES, value = NO_VALUES) {
	const record = {
		seq: ++changeSeq,
		kind,
		name: nodeName(node)
	};
	if (value !== NO_VALUES) {
		record.prev = prev === NO_VALUES ? void 0 : preview(prev);
		record.value = preview(value);
	}
	record.stack = captureStack();
	node._devChange = record;
	checkWideWrite(node, kind);
}
/** Record a derived change (memo produced a new value) with its causes. */
function stampDerived(node, causes) {
	node._devChange = {
		seq: ++changeSeq,
		kind: "derived",
		name: nodeName(node),
		causes
	};
}
/**
* Collect the deps whose committed change is newer than this node's previous
* run. Called at recompute entry, while `_deps` still holds the previous
* run's links. A refresh() stamp on the node itself also counts — that is a
* self-invalidation, not a dep change.
*/
function collectCauses(el) {
	const seen = el._devSeenSeq ?? 0;
	const causes = [];
	const self = el._devChange;
	if (self !== void 0 && self.seq > seen && self.kind === "refresh") causes.push(self);
	for (let l = el._deps; l !== null; l = l._nextDep) {
		const change = l._dep._devChange;
		if (change !== void 0 && change.seq > seen) causes.push(change);
	}
	return causes;
}
/** Advance the node's seen-cursor to the present. Call after every run. */
function markSeen(el) {
	el._devSeenSeq = changeSeq;
}
/** Snapshot the node's current dep identities (call before a run replaces them). */
function captureDeps(el) {
	const deps = [];
	for (let l = el._deps; l !== null; l = l._nextDep) deps.push(l._dep);
	return deps;
}
/**
* Wide-scope warning — the coarse-read / helper-leak signature: one scope
* subscribed to dozens of sources re-runs when ANY of them change. Fired from
* recordRerun for re-runs and directly from recompute for creation runs (a
* memo can be born too wide). Re-warns only on 50% further growth.
*/
function checkDepWidth(el) {
	const limit = options.wideDeps;
	if (limit === false) return;
	let count = 0;
	const names = [];
	for (let l = el._deps; l !== null; l = l._nextDep) {
		count++;
		if (names.length < 12) names.push(nodeName(l._dep));
	}
	const node = el;
	if (count < limit || count < (node._devWideWarnedAt ?? 0) * 1.5) return;
	node._devWideWarnedAt = count;
	const message = `[WIDE_SCOPE_DEPS] ${el._type ? "effect" : "memo"} "${nodeName(el)}" is subscribed to ${count} sources — it re-runs when any of them change. Narrow its reads or split it into smaller memos. Sources: ${names.join(", ")}${count > names.length ? ", …" : ""}`;
	emitDiagnostic({
		code: "WIDE_SCOPE_DEPS",
		kind: "perf",
		severity: "warn",
		message,
		nodeName: nodeName(el),
		data: {
			depCount: count,
			deps: names
		}
	});
	console.warn(message);
}
/**
* Hot-scope warning — flags a scope that re-ran more than `count` times
* inside one `windowMs` window. Warned once per window, with the most recent
* cause chain named so the leaking signal is identified in the message.
*/
function checkHotRuns(el, event) {
	const cfg = options.hotRuns;
	if (cfg === false) return;
	const node = el;
	const now = Date.now();
	if (node._devWinStart === void 0 || now - node._devWinStart > cfg.windowMs) {
		node._devWinStart = now;
		node._devWinCount = 0;
		node._devHotWarned = false;
	}
	node._devWinCount = (node._devWinCount ?? 0) + 1;
	if (node._devHotWarned || node._devWinCount < cfg.count) return;
	node._devHotWarned = true;
	const rootCause = event.causes.map((c) => `"${c.name}" (${c.kind})`).join(", ");
	const message = `[HOT_SCOPE_RERUNS] ${event.nodeKind} "${event.nodeName}" re-ran ${node._devWinCount} times in ${Math.max(1, now - node._devWinStart)}ms — a hot signal is likely leaking into this scope. Latest cause: ${rootCause || "(untracked pull)"}`;
	emitDiagnostic({
		code: "HOT_SCOPE_RERUNS",
		kind: "perf",
		severity: "warn",
		message,
		nodeName: event.nodeName,
		data: {
			runs: node._devWinCount,
			windowMs: cfg.windowMs,
			causes: event.causes.map((c) => c.name)
		}
	});
	console.warn(message);
}
/**
* Time-budget warning — the counterpart of checkHotRuns for the
* few-but-expensive scope: warns when one scope's summed self-time within a
* window exceeds the budget. Warned once per window.
*/
function checkHotTime(el, event) {
	const cfg = options.hotTime;
	if (cfg === false) return;
	const node = el;
	const at = now();
	if (node._devTimeWinStart === void 0 || at - node._devTimeWinStart > cfg.windowMs) {
		node._devTimeWinStart = at;
		node._devTimeWinMs = 0;
		node._devTimeWarned = false;
	}
	node._devTimeWinMs = (node._devTimeWinMs ?? 0) + event.selfMs;
	if (node._devTimeWarned || node._devTimeWinMs < cfg.budgetMs) return;
	node._devTimeWarned = true;
	const rootCause = event.causes.map((c) => `"${c.name}" (${c.kind})`).join(", ");
	const message = `[HOT_SCOPE_TIME] ${event.nodeKind} "${event.nodeName}" spent ${node._devTimeWinMs.toFixed(1)}ms of compute inside one ${cfg.windowMs}ms window (budget ${cfg.budgetMs}ms). Latest cause: ${rootCause || "(untracked pull)"}`;
	emitDiagnostic({
		code: "HOT_SCOPE_TIME",
		kind: "perf",
		severity: "warn",
		message,
		nodeName: event.nodeName,
		data: {
			spentMs: node._devTimeWinMs,
			budgetMs: cfg.budgetMs,
			windowMs: cfg.windowMs,
			causes: event.causes.map((c) => c.name)
		}
	});
	console.warn(message);
}
function recordRerun(el, causes, prevDeps, timing, changed, phase, held) {
	const node = el;
	const newDeps = captureDeps(el);
	const prevSet = new Set(prevDeps);
	const newSet = new Set(newDeps);
	const depsAdded = [];
	const depsRemoved = [];
	for (const d of newDeps) if (!prevSet.has(d)) depsAdded.push(nodeName(d));
	for (const d of prevDeps) if (!newSet.has(d)) depsRemoved.push(nodeName(d));
	const event = {
		run: ++runSeq,
		nodeRuns: node._devRunCount = (node._devRunCount ?? 0) + 1,
		nodeKind: el._type ? "effect" : "memo",
		nodeName: nodeName(el),
		node: el,
		causes,
		depCount: newDeps.length,
		depsAdded,
		depsRemoved,
		selfMs: timing.selfMs,
		totalMs: timing.totalMs,
		changed,
		phase,
		held
	};
	history.push(event);
	if (history.length > options.historyLimit) history.shift();
	recordCosts(event);
	checkHotRuns(el, event);
	checkHotTime(el, event);
	checkDepWidth(el);
	for (const listener of listeners) listener(event);
	if (options.log) console.log(formatRerun(event));
}
function formatCause(cause, depth, out) {
	const pad = "  ".repeat(depth + 1);
	let line = `${pad}← ${cause.kind === "derived" ? "memo" : "signal"} "${cause.name}" ${cause.kind === "derived" ? "changed" : cause.kind} (#${cause.seq})`;
	if (cause.prev !== void 0) line += ` ${cause.prev} → ${cause.value}`;
	out.push(line);
	if (cause.stack) for (const frame of cause.stack) out.push(`${pad}    ${frame}`);
	if (cause.causes && depth < 10) for (const upstream of cause.causes) formatCause(upstream, depth + 1, out);
}
function formatRerun(event) {
	const out = [`[why-run] ${event.nodeKind} "${event.nodeName}" ran (run ${event.nodeRuns}, ${event.selfMs.toFixed(2)}ms${event.changed ? "" : ", unchanged"}${event.phase === "plain" ? "" : `, ${event.phase}`}${event.held ? ", held" : ""})` + (event.causes.length === 0 ? " — no tracked cause (pull or retry)" : "")];
	for (const cause of event.causes) formatCause(cause, 0, out);
	if (event.depsAdded.length > 0 || event.depsRemoved.length > 0) {
		const delta = [...event.depsAdded.map((n) => `+"${n}"`), ...event.depsRemoved.map((n) => `-"${n}"`)].join(" ");
		out.push(`  deps changed: ${delta} (${event.depCount} total)`);
	}
	return out.join("\n");
}
/**
* Values eligible for the unstable-output check: plain objects and arrays
* only. Promises, iterators, Dates, Maps, class instances etc. all have no
* (or unrepresentative) own enumerable keys, so a shallow compare would
* false-positive on them — a fresh Promise is a genuinely new value.
*/
function isPlainShape(v) {
	if (v === null || typeof v !== "object") return false;
	if (Array.isArray(v)) return true;
	const proto = Object.getPrototypeOf(v);
	return proto === Object.prototype || proto === null;
}
/** Shallow structural equivalence, capped so hot paths stay cheap. */
var UNSTABLE_KEY_CAP = 64;
function shallowEquivalent(a, b) {
	const aArr = Array.isArray(a);
	if (aArr !== Array.isArray(b)) return false;
	if (aArr) {
		const arrA = a;
		const arrB = b;
		if (arrA.length !== arrB.length || arrA.length > UNSTABLE_KEY_CAP) return false;
		for (let i = 0; i < arrA.length; i++) if (arrA[i] !== arrB[i]) return false;
		return true;
	}
	const keys = Object.keys(a);
	if (keys.length > UNSTABLE_KEY_CAP || keys.length !== Object.keys(b).length) return false;
	for (const key of keys) if (!(key in b) || a[key] !== b[key]) return false;
	return true;
}
/**
* Unstable-output warning — the fan-out amplifier signature: a memo whose
* committed value is referentially new but structurally identical run after
* run has an equality gate that never closes, so ALL its subscribers re-run
* on EVERY upstream change. Checked only on plain (non-overlay) changed runs;
* a genuinely different value (or a non-plain shape) resets the streak.
*/
function checkUnstableOutput(el, prevValue, newValue) {
	const limit = options.unstableMemos;
	if (typeof limit !== "number") return;
	const node = el;
	if (prevValue === newValue || !isPlainShape(prevValue) || !isPlainShape(newValue) || !shallowEquivalent(prevValue, newValue)) {
		node._devUnstableRuns = 0;
		node._devUnstableWarned = false;
		return;
	}
	node._devUnstableRuns = (node._devUnstableRuns ?? 0) + 1;
	if (node._devUnstableWarned || node._devUnstableRuns < limit) return;
	node._devUnstableWarned = true;
	const shape = Array.isArray(newValue) ? "array" : "object";
	const message = `[UNSTABLE_MEMO_OUTPUT] memo "${nodeName(el)}" produced a new-but-equivalent ${shape} on ${node._devUnstableRuns} consecutive runs — its equality gate never closes, so every subscriber re-runs on every upstream change. Return stable references or pass an \`equals\` option.`;
	emitDiagnostic({
		code: "UNSTABLE_MEMO_OUTPUT",
		kind: "perf",
		severity: "warn",
		message,
		nodeName: nodeName(el),
		data: {
			runs: node._devUnstableRuns,
			shape
		}
	});
	console.warn(message);
}
var asyncStartSeq = 0;
var asyncStartTime = 0;
var asyncStartValue;
var engineHooks = {
	recomputeStart(el, create) {
		frames.push({
			start: now(),
			childMs: 0,
			causes: create ? null : collectCauses(el),
			prevDeps: create ? null : captureDeps(el),
			prevValue: el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value
		});
	},
	derivedChanged(el) {
		const frame = frames[frames.length - 1];
		stampDerived(el, frame !== void 0 && frame.causes !== null ? frame.causes : []);
	},
	recomputeEnd(el, _create, changed, optimistic, transition, held) {
		const frame = frames.pop();
		if (frame === void 0) return;
		const totalMs = now() - frame.start;
		if (frames.length > 0) frames[frames.length - 1].childMs += totalMs;
		const selfMs = Math.max(0, totalMs - frame.childMs);
		if (frame.causes !== null && changed && !optimistic && !transition && !el._type) checkUnstableOutput(el, frame.prevValue, el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value);
		if (frame.causes !== null) recordRerun(el, frame.causes, frame.prevDeps, {
			selfMs,
			totalMs
		}, changed, optimistic ? "optimistic" : transition ? "transition" : "plain", held);
		else checkDepWidth(el);
		markSeen(el);
	},
	write(el, prev, value) {
		stampWrite(el, "write", prev, value);
	},
	refreshed(el) {
		stampWrite(el, "refresh");
	},
	asyncStart(el) {
		asyncStartSeq = el._devChange?.seq ?? 0;
		asyncStartTime = el._time;
		asyncStartValue = el._value;
	},
	asyncEnd(el, prev, value, direct) {
		if (direct) {
			if (el._value !== asyncStartValue || el._time !== asyncStartTime || el._pendingValue === value) stampWrite(el, "async", prev === void 0 ? NO_VALUES : prev, value);
			return;
		}
		const change = el._devChange;
		if (change !== void 0 && change.seq > asyncStartSeq && change.kind === "write") stampWrite(el, "async", NO_VALUES, value);
	}
};
var attribution = {
	enable(opts) {
		options = {
			...defaultOptions,
			...opts
		};
		frames.length = 0;
		scopeCosts.clear();
		writeCosts.clear();
		setAttributionHooks(engineHooks);
	},
	disable() {
		listeners.clear();
		history = [];
		frames.length = 0;
		scopeCosts.clear();
		writeCosts.clear();
		setAttributionHooks(null);
	},
	subscribe(listener) {
		listeners.add(listener);
		return () => listeners.delete(listener);
	},
	history() {
		return history;
	},
	why(target) {
		const node = target?.[$REFRESH] ?? target;
		return history.filter((event) => event.node === node);
	},
	subscriptions(target) {
		const node = target?.[$REFRESH] ?? target;
		const names = [];
		for (let l = node?._deps ?? null; l !== null; l = l._nextDep) names.push(nodeName(l._dep));
		return names;
	},
	costs() {
		return {
			scopes: [...scopeCosts.values()].sort((a, b) => b.selfMs - a.selfMs),
			writes: [...writeCosts.values()].sort((a, b) => b.downstreamMs - a.downstreamMs)
		};
	},
	format: formatRerun
};
/** First warning when a node's live edge count reaches this size. */
var GRAPH_SIZE_WARN_AT = 2e3;
/** Repeat the warning at this interval after the first. */
var GRAPH_SIZE_WARN_EVERY = 500;
var hooks = {};
var diagnosticListeners = /* @__PURE__ */ new Set();
var diagnosticCaptures = /* @__PURE__ */ new Set();
var diagnosticSequence = 0;
var DEV$1 = {
	hooks,
	diagnostics: {
		subscribe(listener) {
			diagnosticListeners.add(listener);
			return () => diagnosticListeners.delete(listener);
		},
		capture() {
			const events = [];
			diagnosticCaptures.add(events);
			return {
				get events() {
					return events;
				},
				clear() {
					events.length = 0;
				},
				stop() {
					diagnosticCaptures.delete(events);
					return [...events];
				}
			};
		}
	},
	get attribution() {
		return attribution;
	},
	getChildren,
	getSignals,
	getParent,
	getSources,
	getObservers
};
function emitDiagnostic(event) {
	const entry = {
		sequence: ++diagnosticSequence,
		...event
	};
	for (const listener of diagnosticListeners) listener(entry);
	for (const capture of diagnosticCaptures) capture.push(entry);
	return entry;
}
/**
* Shared strict-read diagnostics for core read() and the store proxy traps.
* Single source for the message text — the #2897 safeguard parity between
* memos and stores is exactly these firing identically from both paths.
*/
function throwPendingUntrackedRead(strictReadLabel, fields) {
	const message = `[PENDING_ASYNC_UNTRACKED_READ] Reading a pending async value directly in ${strictReadLabel}. Async values must be read within a tracking scope (JSX, a memo, or an effect's compute function).`;
	emitDiagnostic({
		code: "PENDING_ASYNC_UNTRACKED_READ",
		kind: "async",
		severity: "error",
		message,
		...fields,
		data: { strictRead: strictReadLabel }
	});
	throw new Error(message);
}
function warnStrictReadUntracked(strictReadLabel, fields) {
	const message = `[STRICT_READ_UNTRACKED] Reactive value read directly in ${strictReadLabel} will not update. Move it into a tracking scope (JSX, a memo, or an effect's compute function).`;
	emitDiagnostic({
		code: "STRICT_READ_UNTRACKED",
		kind: "strict-read",
		severity: "warn",
		message,
		data: { strictRead: strictReadLabel },
		...fields
	});
	console.warn(message);
}
function registerGraph(value, owner) {
	value._owner = owner;
	if (owner) {
		if (!owner._signals) owner._signals = [];
		owner._signals.push(value);
	}
	DEV$1.hooks.onGraph?.(value, owner);
}
function clearSignals(node) {
	node._signals = void 0;
}
function getChildren(owner) {
	const children = [];
	let child = owner._firstChild;
	while (child) {
		children.push(child);
		child = child._nextSibling;
	}
	return children;
}
function getSignals(owner) {
	return owner._signals ? [...owner._signals] : [];
}
function getParent(owner) {
	return owner._parent;
}
function getSources(computation) {
	const sources = [];
	let link = computation._deps;
	while (link) {
		sources.push(link._dep);
		link = link._nextDep;
	}
	return sources;
}
function getObservers(node) {
	const observers = [];
	let link = node._subs;
	while (link) {
		observers.push(link._sub);
		link = link._nextSub;
	}
	return observers;
}
function shouldWarnGraphSize(count) {
	return count >= GRAPH_SIZE_WARN_AT && (count - GRAPH_SIZE_WARN_AT) % GRAPH_SIZE_WARN_EVERY === 0;
}
/**
* DEV-only: bump live edge counts after a new graph link and warn when a
* node grows an unusually large fan-out (many subscribers on one source) or
* fan-in (many sources on one computation). Repeat-reads that `link()`
* dedupes never reach here. Always-on in dev — unlike the opt-in attribution
* engine, a graph-size pathology should surface without asking.
*/
function noteGraphLink(dep, sub) {
	const fanOut = dep._subCount = (dep._subCount || 0) + 1;
	const fanIn = sub._depCount = (sub._depCount || 0) + 1;
	if (shouldWarnGraphSize(fanOut)) {
		const name = dep._name;
		const message = `[HUGE_FAN_OUT] ${name ? `Signal "${name}"` : "A signal"} has ${fanOut} subscribers. Each will re-run when it changes. If many independent computations read the same value (for example every row of a list comparing against one selected id), prefer a per-key store or projection so only the items whose result flipped update.`;
		emitDiagnostic({
			code: "HUGE_FAN_OUT",
			kind: "graph",
			severity: "warn",
			message,
			nodeName: name,
			ownerId: dep.id,
			ownerName: name,
			data: { count: fanOut }
		});
		console.warn(message);
	}
	if (shouldWarnGraphSize(fanIn)) {
		const name = sub._name;
		const message = `[HUGE_FAN_IN] ${name ? `Computation "${name}"` : "A computation"} has ${fanIn} sources. It will re-run when any of them change. Narrow the read or split the derivation so each computation tracks only what it needs.`;
		emitDiagnostic({
			code: "HUGE_FAN_IN",
			kind: "graph",
			severity: "warn",
			message,
			nodeName: name,
			ownerId: sub.id,
			ownerName: name,
			data: { count: fanIn }
		});
		console.warn(message);
	}
}
/** DEV-only: drop live edge counts when a link is removed. */
function unnoteGraphLink(link) {
	const dep = link._dep;
	const sub = link._sub;
	if (dep._subCount) dep._subCount--;
	if (sub._depCount) sub._depCount--;
}
function createAsyncReporters() {
	return /* @__PURE__ */ new Map();
}
/**
* Companion-vs-oracle census (#2838 pre-work). A NON-ASSERTING diff logger:
* at the end of every flush it compares each live companion's cached state
* against a fresh oracle and logs every distinct divergence fingerprint once
* (console, `[census]` prefix). Legit lane-scoped windows will show up too —
* the census exists to enumerate the full taxonomy of mid-flight divergence
* so the write-driven redesign knows every case it must produce, not to
* judge them. Enabled only when the COMPANION_CENSUS env var is set (in
* addition to `false`), so normal test runs pay one boolean check.
*/
typeof globalThis !== "undefined" && globalThis.process?.env?.COMPANION_CENSUS;
var signalLanes = /* @__PURE__ */ new WeakMap();
var activeLanes = /* @__PURE__ */ new Set();
/**
* Get an existing lane for a signal or create a new one.
* Reuses lane for multiple writes to the same signal.
*/
function getOrCreateLane(signal) {
	let lane = signalLanes.get(signal);
	if (lane) return findLane(lane);
	const parentOptLane = (signal._x?._parentSource)?._x?._optimisticLane;
	const parentLane = parentOptLane ? findLane(parentOptLane) : null;
	lane = {
		_source: signal,
		_pendingAsync: /* @__PURE__ */ new Set(),
		_effectQueues: [[], []],
		_mergedInto: null,
		_transition: activeTransition,
		_parentLane: parentLane
	};
	signalLanes.set(signal, lane);
	activeLanes.add(lane);
	adoptCompanionLane(signal._x?._pendingSignal, lane);
	adoptCompanionLane(signal._x?._latestValueComputed, lane);
	return lane;
}
function adoptCompanionLane(companion, parent) {
	if (!companion) return;
	const companionLane = signalLanes.get(companion);
	if (!companionLane) return;
	const root = findLane(companionLane);
	if (root !== parent && root._source === companion && !root._parentLane) root._parentLane = parent;
}
/**
* Union-find: find the root lane.
*/
function findLane(lane) {
	while (lane._mergedInto) lane = lane._mergedInto;
	return lane;
}
/**
* Merge two lanes when their dependency graphs overlap.
*/
function mergeLanes(lane1, lane2) {
	lane1 = findLane(lane1);
	lane2 = findLane(lane2);
	if (lane1 === lane2) return lane1;
	lane2._mergedInto = lane1;
	for (const node of lane2._pendingAsync) lane1._pendingAsync.add(node);
	lane2._pendingAsync.clear();
	lane1._effectQueues[0].push(...lane2._effectQueues[0]);
	lane1._effectQueues[1].push(...lane2._effectQueues[1]);
	lane2._effectQueues[0].length = 0;
	lane2._effectQueues[1].length = 0;
	return lane1;
}
/**
* Resolve a node's lane: follow union-find chain, verify active, clear if stale.
*/
function resolveLane(el) {
	const lane = el._x?._optimisticLane;
	if (!lane) return void 0;
	const root = findLane(lane);
	if (activeLanes.has(root)) return root;
	if (el._x !== null) el._x._optimisticLane = void 0;
}
function resolveTransition(el) {
	if (hasActiveOverride$1(el) && el._x?._overrideOwner) {
		const owner = ext(el)._overrideOwner = currentTransition(el._x?._overrideOwner);
		if (owner._done !== true) return owner;
		if (el._x !== null) el._x._overrideOwner = null;
	}
	return resolveLane(el)?._transition ?? el._transition;
}
/**
* Check if a node has an active optimistic override.
*/
function hasActiveOverride$1(el) {
	const x = el._x;
	return x !== null && x._overrideValue !== void 0 && x._overrideValue !== NOT_PENDING;
}
/**
* Assign or merge a lane onto a node. At convergence points (node already has
* a different active lane), merge unless the node has an active override.
*/
function assignOrMergeLane(el, sourceLane) {
	const sourceRoot = findLane(sourceLane);
	const existing = el._x?._optimisticLane;
	if (existing) {
		if (existing._mergedInto) {
			ext(el)._optimisticLane = sourceLane;
			el._config |= CONFIG_HAS_LANE;
			return;
		}
		const existingRoot = findLane(existing);
		if (activeLanes.has(existingRoot)) {
			if (existingRoot !== sourceRoot && !hasActiveOverride$1(el)) if (sourceRoot._parentLane && findLane(sourceRoot._parentLane) === existingRoot) {
				ext(el)._optimisticLane = sourceLane;
				el._config |= CONFIG_HAS_LANE;
			} else if (existingRoot._parentLane && findLane(existingRoot._parentLane) === sourceRoot);
			else mergeLanes(sourceRoot, existingRoot);
			return;
		}
	}
	ext(el)._optimisticLane = sourceLane;
	el._config |= CONFIG_HAS_LANE;
}
var transitions = /* @__PURE__ */ new Set();
var dirtyQueue = {
	_heap: new Array(2e3).fill(void 0),
	_marked: false,
	_min: 0,
	_max: 0
};
var zombieQueue = {
	_heap: new Array(2e3).fill(void 0),
	_marked: false,
	_min: 0,
	_max: 0
};
/** runHeap callback that discards a queued zombie recompute instead of running
* it: unlink pure recompute entries; strip just the recompute bit from dirtied
* height-adjust entries so their height work still happens. */
function cancelZombieRecompute(el) {
	if (el._flags & REACTIVE_IN_HEAP_HEIGHT) el._flags &= -12;
	else {
		deleteFromHeap(el, zombieQueue);
		el._flags &= -4;
	}
}
var clock = 0;
var activeTransition = null;
var scheduled = false;
var halted = false;
var haltNotified = false;
var syncDepth = 0;
var projectionWriteActive = false;
var inTrackedQueueCallback = false;
var _enforceLoadingBoundary = false;
var _hitUnhandledAsync = false;
var transientStoreNodes = /* @__PURE__ */ new Set();
function canUseSimpleSyncFlush(queue) {
	const batch = queue._batch;
	return transitions.size === 0 && activeLanes.size === 0 && queue._children.length === 0 && batch._optimisticNodes.length === 0 && batch._affectsNodes.length === 0 && batch._optimisticStores.size === 0 && transientStoreNodes.size === 0;
}
function sweepTransientStoreNodes() {
	if (transientStoreNodes.size === 0) return;
	for (const node of transientStoreNodes) {
		if (node._subs !== null) {
			transientStoreNodes.delete(node);
			continue;
		}
		if (node._pendingValue !== NOT_PENDING) continue;
		if (node._x?._overrideValue !== void 0 && node._x?._overrideValue !== NOT_PENDING) continue;
		if (node._x?._affectsCount) continue;
		transientStoreNodes.delete(node);
		node._x?._unobserved?.();
	}
}
function resetUnhandledAsync() {
	_hitUnhandledAsync = false;
}
/**
* Toggles the dev-mode "must be inside a `<Loading>` boundary" enforcement
* window. Only `render()` calls this — wrapping the initial mount so that a
* top-level uncaught async read surfaces the diagnostic. Not part of the
* user-facing API.
*
* @internal
*/
function enforceLoadingBoundary(enabled) {
	_enforceLoadingBoundary = enabled;
}
function setProjectionWriteActive(value) {
	projectionWriteActive = value;
}
function setTrackedQueueCallback(value) {
	inTrackedQueueCallback = value;
}
var inEffectCallback = false;
function setEffectCallback(value) {
	inEffectCallback = value;
}
/**
* Ambient work IS a transaction: the global queue always carries one
* current-transaction-shaped batch (`globalQueue._batch`). With no transition
* active, registrations (pending commits, optimistic nodes, affects marks,
* optimistic stores) land in a plain ambient batch that the plain flush
* finalizes; when a transition initializes it adopts the ambient batch's
* contents and `_batch` becomes the transition itself, so later registrations
* land there directly — no per-field aliasing.
*/
function createBatch() {
	return {
		_time: clock,
		_pendingNodes: [],
		_asyncReporters: createAsyncReporters(),
		_optimisticNodes: [],
		_affectsNodes: [],
		_optimisticStores: /* @__PURE__ */ new Set(),
		_actions: [],
		_queueStash: {
			_queues: [[], []],
			_children: []
		},
		_done: false,
		_gatedSubs: /* @__PURE__ */ new Set()
	};
}
function mergeTransitionState(target, outgoing) {
	outgoing._done = target;
	target._actions.push(...outgoing._actions);
	for (const lane of activeLanes) if (lane._transition === outgoing) lane._transition = target;
	if (outgoing._optimisticNodes.length) {
		target._optimisticNodes.push(...outgoing._optimisticNodes);
		outgoing._optimisticNodes.length = 0;
	}
	if (outgoing._affectsNodes.length) {
		target._affectsNodes.push(...outgoing._affectsNodes);
		outgoing._affectsNodes.length = 0;
	}
	for (const store of outgoing._optimisticStores) target._optimisticStores.add(store);
	for (const [source, reporters] of outgoing._asyncReporters) {
		let targetReporters = target._asyncReporters.get(source);
		if (!targetReporters) target._asyncReporters.set(source, targetReporters = /* @__PURE__ */ new Set());
		for (const reporter of reporters) targetReporters.add(reporter);
	}
	for (const sub of outgoing._gatedSubs) target._gatedSubs.add(sub);
}
function schedule() {
	if (halted) {
		notifyHalted();
		return;
	}
	if (scheduled) return;
	scheduled = true;
	if (!syncDepth && !globalQueue._running && !projectionWriteActive) queueMicrotask(flush);
}
/**
* Permanently halts the reactive system. Called when a user error escapes
* every boundary — app state is undefined at that point, so scheduling stops
* entirely rather than limping along with a half-applied update.
*/
function haltReactivity(cause) {
	if (halted) return;
	halted = true;
	let message = "[REACTIVITY_HALTED]";
	message += " An uncaught error halted the reactive system. No further updates will be processed. Handle errors with createErrorBoundary/<Errored> or treat this as a crash.";
	emitDiagnostic({
		code: "REACTIVITY_HALTED",
		kind: "error",
		severity: "error",
		message
	});
	cause === void 0 ? console.error(message) : console.error(message, cause);
}
function notifyHalted() {
	if (haltNotified) return;
	haltNotified = true;
	console.error("[REACTIVITY_HALTED] Update ignored: the reactive system was halted by an earlier uncaught error.");
}
/** @internal Test/dev-reload hook. Revives scheduling after a halt. */
function resetErrorHalt() {
	halted = false;
	haltNotified = false;
}
var queueRunToken = 0;
var Queue = class {
	_parent = null;
	_queues = [[], []];
	_children = [];
	_ranAt = 0;
	created = clock;
	addChild(child) {
		this._children.push(child);
		child._parent = this;
	}
	removeChild(child) {
		const index = this._children.indexOf(child);
		if (index >= 0) {
			this._children.splice(index, 1);
			child._parent = null;
		}
	}
	notify(node, mask, flags, error) {
		if (this._parent) return this._parent.notify(node, mask, flags, error);
		return false;
	}
	run(type) {
		if (this._queues[type - 1].length) {
			const effects = this._queues[type - 1];
			this._queues[type - 1] = [];
			runQueue$1(effects, type);
		}
		const children = this._children;
		const token = ++queueRunToken;
		for (let i = 0; i < children.length;) {
			const child = children[i];
			if (child._ranAt !== token) {
				child._ranAt = token;
				child.run?.(type);
				if (children[i] !== child) {
					i = 0;
					continue;
				}
			}
			i++;
		}
	}
	enqueue(type, fn) {
		if (type) if (currentOptimisticLane) findLane(currentOptimisticLane)._effectQueues[type - 1].push(fn);
		else this._queues[type - 1].push(fn);
		schedule();
	}
	stashQueues(stub) {
		stub._queues[0].push(...this._queues[0]);
		stub._queues[1].push(...this._queues[1]);
		this._queues = [[], []];
		for (let i = 0; i < this._children.length; i++) {
			let child = this._children[i];
			let childStub = stub._children[i];
			if (!childStub) {
				childStub = {
					_queues: [[], []],
					_children: []
				};
				stub._children[i] = childStub;
			}
			child.stashQueues(childStub);
		}
	}
	restoreQueues(stub) {
		this._queues[0].push(...stub._queues[0]);
		this._queues[1].push(...stub._queues[1]);
		for (let i = 0; i < stub._children.length; i++) {
			const childStub = stub._children[i];
			let child = this._children[i];
			if (child) child.restoreQueues(childStub);
		}
	}
};
var GlobalQueue = class GlobalQueue extends Queue {
	_running = false;
	_batch = createBatch();
	static _update;
	static _dispose;
	static _runEffect;
	static _clearOptimisticStores = null;
	static _releaseAffectsScope = null;
	static _releaseAffectsMarks = null;
	static _markAffects = null;
	static _releaseAffectsMark = null;
	static _wireExternalSource = null;
	static _externalUntrack = null;
	static _syncCompanions = null;
	static _updatePendingSignal = null;
	static _updateChildCompanions = null;
	static _snapCompanions = null;
	static _latestRead = null;
	static _pendingCheck = null;
	static _recordFresh = null;
	static _applyReask = null;
	static _repollVerdicts = null;
	static _witnessAffects = null;
	static _wakeSuppressedProbes = null;
	static _optimisticWrite = null;
	static _resolveOptimistic = null;
	static _transitionBlocked = null;
	static _cleanupLanes = null;
	static _runLaneEffects = null;
	static _gatedRead = null;
	static _laneSuspends = null;
	static _laneReadsCommitted = null;
	static _recomputeLane = null;
	static _laneAsyncPending = null;
	static _laneAsyncSettled = null;
	static _trackOptimisticStore = null;
	flush() {
		if (this._running) return;
		this._running = true;
		try {
			runHeap(dirtyQueue, GlobalQueue._update);
			if (activeTransition) {
				if (!transitionComplete(activeTransition)) {
					const stashedTransition = activeTransition;
					runHeap(zombieQueue, this._batch === stashedTransition ? cancelZombieRecompute : GlobalQueue._update);
					if (this._batch === stashedTransition) currentBatch = this._batch = createBatch();
					if (activeLanes.size) {
						GlobalQueue._runLaneEffects(EFFECT_RENDER);
						GlobalQueue._runLaneEffects(EFFECT_USER);
					}
					this.stashQueues(stashedTransition._queueStash);
					clock++;
					scheduled = dirtyQueue._max >= dirtyQueue._min || this._batch._pendingNodes.length > 0;
					reassignPendingTransition(stashedTransition._pendingNodes);
					activeTransition = null;
					finalizePureQueue(null, true);
					return;
				}
				const completingTransition = activeTransition;
				const batch = this._batch;
				batch !== completingTransition && batch._pendingNodes.push(...completingTransition._pendingNodes);
				this.restoreQueues(completingTransition._queueStash);
				transitions.delete(completingTransition);
				activeTransition = null;
				reassignPendingTransition(batch._pendingNodes);
				finalizePureQueue(completingTransition);
				if (batch === completingTransition) {
					const fresh = createBatch();
					fresh._pendingNodes = batch._pendingNodes;
					fresh._optimisticNodes = batch._optimisticNodes;
					fresh._affectsNodes = batch._affectsNodes;
					fresh._optimisticStores = batch._optimisticStores;
					currentBatch = this._batch = fresh;
				}
			} else if (canUseSimpleSyncFlush(this)) {
				commitPendingNodes();
				if (dirtyQueue._max >= dirtyQueue._min) {
					runHeap(dirtyQueue, GlobalQueue._update);
					commitPendingNodes();
				}
			} else {
				if (transitions.size) runHeap(zombieQueue, GlobalQueue._update);
				finalizePureQueue();
			}
			clock++;
			scheduled = dirtyQueue._max >= dirtyQueue._min;
			activeLanes.size && GlobalQueue._runLaneEffects(EFFECT_RENDER);
			this.run(EFFECT_RENDER);
			activeLanes.size && GlobalQueue._runLaneEffects(EFFECT_USER);
			this.run(EFFECT_USER);
			if (!scheduled && !activeTransition && transitions.size === 0 && activeLanes.size === 0) {}
			DEV$1.hooks.onUpdate?.();
		} finally {
			this._running = false;
		}
	}
	notify(node, mask, flags, error) {
		if (mask & STATUS_PENDING) {
			if (flags & STATUS_PENDING) {
				const actualError = error !== void 0 ? error : node._x?._error;
				if (actualError?._markVisual) return true;
				if (activeTransition && actualError) {
					const source = actualError.source;
					let reporters = activeTransition._asyncReporters.get(source);
					if (!reporters) activeTransition._asyncReporters.set(source, reporters = /* @__PURE__ */ new Set());
					const prevSize = reporters.size;
					reporters.add(node);
					if (reporters.size !== prevSize) {
						schedule();
						GlobalQueue._wakeSuppressedProbes?.(activeTransition);
					}
				}
				if (_enforceLoadingBoundary) _hitUnhandledAsync = true;
			}
			return true;
		}
		return false;
	}
	initTransition(transition) {
		if (transition) transition = currentTransition(transition);
		if (transition && transition === activeTransition) return;
		if (!transition && activeTransition && activeTransition._time === clock) return;
		if (!activeTransition) activeTransition = transition ?? createBatch();
		else if (transition) {
			const outgoing = activeTransition;
			mergeTransitionState(transition, outgoing);
			transitions.delete(outgoing);
			activeTransition = transition;
		}
		transitions.add(activeTransition);
		activeTransition._time = clock;
		const batch = this._batch;
		if (batch !== activeTransition) {
			for (let i = 0; i < batch._pendingNodes.length; i++) {
				const node = batch._pendingNodes[i];
				node._transition = activeTransition;
				activeTransition._pendingNodes.push(node);
			}
			for (let i = 0; i < batch._optimisticNodes.length; i++) {
				const node = batch._optimisticNodes[i];
				node._transition = activeTransition;
				activeTransition._optimisticNodes.push(node);
			}
			if (batch._affectsNodes.length) activeTransition._affectsNodes.push(...batch._affectsNodes);
			for (const store of batch._optimisticStores) activeTransition._optimisticStores.add(store);
			if (batch._gatedSubs.size) {
				for (const sub of batch._gatedSubs) activeTransition._gatedSubs.add(sub);
				batch._gatedSubs.clear();
			}
			currentBatch = this._batch = activeTransition;
		}
		for (const lane of activeLanes) if (!lane._transition) lane._transition = activeTransition;
	}
};
function queuePendingNode(node) {
	currentBatch._pendingNodes.push(node);
}
var reaskArmed = false;
/** §12d: bumped by every recompute and every new subscriber edge. A node's
* staged-rewrite skip is sound only while NOTHING recomputed or linked since
* its last notify — a mid-batch pull can clean a marked subscriber, and a
* skipped re-write would leave it stale. */
var notifyEpoch = 0;
function bumpNotifyEpoch() {
	notifyEpoch++;
}
function armReaskClear() {
	reaskArmed = true;
}
function insertSubs(node, optimistic = false) {
	node._notifiedAt = notifyEpoch;
	const cfg = node._config;
	const sourceLane = (cfg & CONFIG_HAS_LANE ? node._x?._optimisticLane : void 0) || currentOptimisticLane;
	const hasSnapshot = (cfg & CONFIG_HAS_SNAPSHOT) !== 0 && node._x?._snapshotValue !== void 0;
	const clearReask = reaskArmed;
	for (let s = node._subs; s !== null; s = s._nextSub) {
		const sub = s._sub;
		if (clearReask) sub._flags &= -2049;
		if (sub._flags & REACTIVE_RECOMPUTING_DEPS && s._gen === sub._depGen && s !== sub._depsTail) sub._flags |= REACTIVE_MISSED_WAKE;
		if (hasSnapshot && sub._config & CONFIG_IN_SNAPSHOT_SCOPE) {
			sub._flags |= REACTIVE_SNAPSHOT_STALE;
			continue;
		}
		if (optimistic && sourceLane) {
			sub._flags |= REACTIVE_OPTIMISTIC_DIRTY;
			assignOrMergeLane(sub, sourceLane);
		} else if (optimistic) {
			sub._flags |= REACTIVE_OPTIMISTIC_DIRTY;
			if (sub._x) sub._x._optimisticLane = void 0;
		}
		enqueueSub(sub);
	}
}
function commitPendingNode(n) {
	const c = n;
	if (!c._fn) {
		if (n._pendingValue !== NOT_PENDING) {
			n._value = n._pendingValue;
			n._pendingValue = NOT_PENDING;
		}
		if (n._config & CONFIG_HAS_COMPANIONS) GlobalQueue._snapCompanions(n);
		return;
	}
	if (n._pendingValue !== NOT_PENDING) {
		n._value = n._pendingValue;
		n._pendingValue = NOT_PENDING;
		if (n._type && n._type !== EFFECT_TRACKED) n._modified = true;
	}
	c._loading = false;
	c._flags &= -1025;
	if (!(c._statusFlags & STATUS_PENDING)) c._statusFlags &= -5;
	if (c._x != null && (c._x._pendingFirstChild !== null || c._x._pendingDisposal !== null)) GlobalQueue._dispose(c, false, true);
	if (n._config & CONFIG_HAS_COMPANIONS) GlobalQueue._snapCompanions(n);
}
var storeCommitHook = null;
function setStoreCommitHook(fn) {
	storeCommitHook = fn;
}
function commitPendingNodes() {
	const pendingNodes = currentBatch._pendingNodes;
	for (let i = 0; i < pendingNodes.length; i++) commitPendingNode(pendingNodes[i]);
	pendingNodes.length = 0;
	storeCommitHook?.();
}
function finalizePureQueue(completingTransition = null, incomplete = false) {
	const resolvePending = !incomplete;
	if (resolvePending) commitPendingNodes();
	if (!incomplete && globalQueue._children.length) checkBoundaryChildren(globalQueue);
	const ranHeap = dirtyQueue._max >= dirtyQueue._min;
	if (ranHeap) runHeap(dirtyQueue, GlobalQueue._update);
	if (resolvePending) {
		if (ranHeap) commitPendingNodes();
		const batch = completingTransition ?? globalQueue._batch;
		if (batch._optimisticNodes.length) GlobalQueue._resolveOptimistic(batch._optimisticNodes);
		if (batch._gatedSubs.size) {
			for (const sub of batch._gatedSubs) {
				if (sub._flags & REACTIVE_DISPOSED) continue;
				enqueueSub(sub);
			}
			batch._gatedSubs.clear();
			schedule();
		}
		if (batch._affectsNodes.length) {
			GlobalQueue._releaseAffectsMarks(batch._affectsNodes);
			if (globalQueue._children.length) checkBoundaryChildren(globalQueue);
		}
		if (batch._optimisticStores.size) GlobalQueue._clearOptimisticStores(batch._optimisticStores, completingTransition);
		sweepTransientStoreNodes();
		if (activeLanes.size) GlobalQueue._cleanupLanes(completingTransition);
	}
}
function checkBoundaryChildren(queue) {
	for (const child of queue._children) {
		child._checkSources?.();
		checkBoundaryChildren(child);
	}
}
/**
* Count of live `affects()` registrations across the system (including
* store-scope inherited marks). Gates the read-path mark check in `read()` so
* graphs that never use the feature pay one integer compare.
*/
var activeAffectsMarks = 0;
/**
* Counter mutation seam for the mark engine in affects.ts: an imported `let`
* binding is read-only, and the read-path gate above must stay a plain module
* variable so `read()` pays one integer compare, not a function call.
*
* @internal
*/
function shiftAffectsMarks(delta) {
	activeAffectsMarks += delta;
}
function reassignPendingTransition(pendingNodes) {
	for (let i = 0; i < pendingNodes.length; i++) pendingNodes[i]._transition = activeTransition;
}
var globalQueue = new GlobalQueue();
var currentBatch = globalQueue._batch;
function flush(fn) {
	if (fn) {
		syncDepth++;
		try {
			return fn();
		} finally {
			try {
				flush();
			} finally {
				syncDepth--;
			}
		}
	}
	if (globalQueue._running) {
		if (inTrackedQueueCallback) throw new Error("Cannot call flush() from inside onSettled or createTrackedEffect. flush() is not reentrant there. Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush()).");
		if (inEffectCallback) {
			const message = "[FLUSH_IN_EFFECT_CALLBACK] flush() called from inside an effect callback is a no-op: the flush that runs effects is already in progress. Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush()).";
			emitDiagnostic({
				code: "FLUSH_IN_EFFECT_CALLBACK",
				kind: "lifecycle",
				severity: "warn",
				message
			});
			console.warn(message);
		}
		return;
	}
	if (halted) return;
	let count = 0;
	while (scheduled || activeTransition) {
		if (++count === 1e5) throw new Error("Potential Infinite Loop Detected.");
		globalQueue.flush();
	}
}
function runQueue$1(queue, type) {
	for (let i = 0; i < queue.length; i++) queue[i](type);
}
function reporterBlocksSource(reporter, source) {
	if (reporter._flags & 96) return false;
	if (reporter._x?._pendingSources?.has(source)) return true;
	for (let dep = reporter._deps; dep; dep = dep._nextDep) {
		let current = dep._dep;
		while (current) {
			if (current === source || current._firewall === source) return true;
			current = current._x?._parentSource;
		}
	}
	return !!(reporter._statusFlags & STATUS_PENDING && reporter._x?._error instanceof NotReadyError && reporter._x?._error.source === source);
}
function transitionComplete(transition) {
	if (transition._done) return true;
	if (transition._actions.length) return false;
	let done = true;
	for (const [source, reporters] of transition._asyncReporters) {
		let hasLive = false;
		for (const reporter of reporters) {
			if (reporterBlocksSource(reporter, source)) {
				hasLive = true;
				break;
			}
			reporters.delete(reporter);
		}
		if (!hasLive) transition._asyncReporters.delete(source);
		else if (source._statusFlags & STATUS_PENDING && source._x?._error?.source === source) {
			done = false;
			break;
		}
	}
	if (done && GlobalQueue._transitionBlocked?.(transition)) done = false;
	done && (transition._done = true);
	return done;
}
function currentTransition(transition) {
	while (transition._done && typeof transition._done === "object") transition = transition._done;
	return transition;
}
function runInTransition(transition, fn) {
	const prevTransition = activeTransition;
	try {
		activeTransition = currentTransition(transition);
		return fn();
	} finally {
		activeTransition = prevTransition;
	}
}
/** The queue a node belongs to, picked from its own zombie flag. */
function queueFor(n) {
	return n._flags & REACTIVE_ZOMBIE ? zombieQueue : dirtyQueue;
}
/**
* Schedule one subscriber to re-run on the next flush: tracked effects bypass
* the heap and go directly to their effect queue; everything else is inserted
* into its own (zombie-flag-routed) heap with the `_min` cursor pulled down.
*/
function enqueueSub(node) {
	if (node._type === EFFECT_TRACKED) {
		const tracked = node;
		if (!tracked._modified) {
			tracked._modified = true;
			tracked._queue.enqueue(EFFECT_USER, tracked._run);
		}
		return;
	}
	const queue = queueFor(node);
	if (queue._min > node._height) queue._min = node._height;
	insertIntoHeap(node, queue);
}
function actualInsertIntoHeap(n, heap) {
	const parentHeight = (n._parent?._root ? n._parent._parentComputed?._height : n._parent?._height) ?? -1;
	if (parentHeight >= n._height) n._height = parentHeight + 1;
	const height = n._height;
	const heapAtHeight = heap._heap[height];
	if (heapAtHeight === void 0) heap._heap[height] = n;
	else {
		const tail = heapAtHeight._prevHeap;
		tail._nextHeap = n;
		n._prevHeap = tail;
		heapAtHeight._prevHeap = n;
	}
	if (height > heap._max) heap._max = height;
}
function insertIntoHeap(n, heap) {
	let flags = n._flags;
	if (flags & 1036) return;
	if (flags & REACTIVE_CHECK) n._flags = flags & -4 | 10;
	else {
		n._flags = flags | REACTIVE_IN_HEAP;
		if (heap._marked && !(flags & REACTIVE_DIRTY)) heap._marked = false;
	}
	if (!(flags & REACTIVE_IN_HEAP_HEIGHT)) actualInsertIntoHeap(n, heap);
}
function insertIntoHeapHeight(n, heap) {
	let flags = n._flags;
	if (flags & 1052) return;
	n._flags = flags | REACTIVE_IN_HEAP_HEIGHT;
	actualInsertIntoHeap(n, heap);
}
function deleteFromHeap(n, heap) {
	const flags = n._flags;
	if (!(flags & 24)) return;
	n._flags = flags & -25;
	const height = n._height;
	if (n._prevHeap === n) heap._heap[height] = void 0;
	else {
		const next = n._nextHeap;
		const dhh = heap._heap[height];
		const end = next ?? dhh;
		if (n === dhh) heap._heap[height] = next;
		else n._prevHeap._nextHeap = next;
		end._prevHeap = n._prevHeap;
	}
	n._prevHeap = n;
	n._nextHeap = void 0;
}
function markHeap(heap) {
	if (heap._marked) return;
	heap._marked = true;
	for (let i = 0; i <= heap._max; i++) for (let el = heap._heap[i]; el !== void 0; el = el._nextHeap) if (el._flags & REACTIVE_IN_HEAP) markNode(el);
}
function markNode(el, newState = REACTIVE_DIRTY) {
	const flags = el._flags;
	if ((flags & 3) >= newState) return;
	el._flags = flags & -4 | newState;
	for (let link = el._subs; link !== null; link = link._nextSub) markNode(link._sub, REACTIVE_CHECK);
	if (el._config & CONFIG_FW_CHILDREN) for (let child = el._x._child; child !== null; child = child._nextChild) for (let link = child._subs; link !== null; link = link._nextSub) markNode(link._sub, REACTIVE_CHECK);
}
function runHeap(heap, recompute) {
	heap._marked = false;
	for (heap._min = 0; heap._min <= heap._max; heap._min++) {
		let el = heap._heap[heap._min];
		while (el !== void 0) {
			if (el._flags & REACTIVE_IN_HEAP) recompute(el);
			else adjustHeight(el, heap);
			el = heap._heap[heap._min];
		}
	}
	heap._max = 0;
}
function adjustHeight(el, heap) {
	deleteFromHeap(el, heap);
	let newHeight = el._height;
	for (let d = el._deps; d; d = d._nextDep) {
		const dep1 = d._dep;
		const dep = dep1._firewall || dep1;
		if (dep._fn && dep._height >= newHeight) newHeight = dep._height + 1;
	}
	if (el._height !== newHeight) {
		el._height = newHeight;
		for (let s = el._subs; s !== null; s = s._nextSub) insertIntoHeapHeight(s._sub, queueFor(s._sub));
	}
}
var PENDING_OWNER = {};
function markDisposal(el) {
	let child = el._firstChild;
	while (child) {
		const flags = child._flags;
		child._flags = flags | REACTIVE_ZOMBIE;
		if (flags & 24) {
			deleteFromHeap(child, flags & REACTIVE_ZOMBIE ? zombieQueue : dirtyQueue);
			if (flags & REACTIVE_IN_HEAP) insertIntoHeap(child, zombieQueue);
			else insertIntoHeapHeight(child, zombieQueue);
		}
		markDisposal(child);
		child = child._nextSibling;
	}
}
function dispose(node) {
	node._config &= -33;
	unobserved(node);
}
function disposeChildren(node, self = false, zombie) {
	const flags = node._flags;
	if (flags & REACTIVE_DISPOSED) return;
	if (self) {
		node._flags = flags | REACTIVE_DISPOSED;
		const n = node;
		if (n._x?._pendingSignal || n._x?._latestValueComputed) GlobalQueue._snapCompanions(n);
	}
	if (self && true) clearSignals(node);
	if (self && node._fn && node._x !== null) node._x._inFlight = null;
	let child = zombie ? node._x?._pendingFirstChild ?? null : node._firstChild;
	while (child) {
		const nextChild = child._nextSibling;
		const n = child;
		n._config &= -33;
		deleteFromHeap(n, queueFor(n));
		clearDeps(n);
		disposeChildren(child, true);
		child = nextChild;
	}
	if (zombie) {
		if (node._x !== null) node._x._pendingFirstChild = null;
	} else {
		node._firstChild = null;
		node._childCount = 0;
	}
	if (self && !zombie && !(flags & REACTIVE_ZOMBIE) && node._parent !== null && !(node._parent._flags & REACTIVE_DISPOSED)) {
		const prev = node._prevSibling;
		const next = node._nextSibling;
		if (prev !== null) prev._nextSibling = next;
		else node._parent._firstChild = next;
		if (next !== null) next._prevSibling = prev;
		node._prevSibling = null;
	}
	runDisposal(node, zombie);
	if (self && node._cleanup) {
		const effectCleanup = node._cleanup;
		node._cleanup = void 0;
		effectCleanup();
	}
}
function runDisposal(node, zombie) {
	let disposal = zombie ? node._x?._pendingDisposal : node._disposal;
	if (!disposal) return;
	if (Array.isArray(disposal)) for (let i = 0; i < disposal.length; i++) {
		const callable = disposal[i];
		callable.call(callable);
	}
	else disposal.call(disposal);
	if (zombie) {
		if (node._x !== null) node._x._pendingDisposal = null;
	} else node._disposal = null;
}
function childId(owner, consume) {
	let counter = owner;
	while (counter._config & CONFIG_TRANSPARENT && counter._parent) counter = counter._parent;
	if (counter.id != null) return formatId(counter.id, consume ? counter._childCount++ : counter._childCount);
	throw new Error("Cannot get child id from owner without an id");
}
/**
* Allocates and returns the next stable child id for `owner`. Used by
* hydration plumbing and `createUniqueId`. Not part of the user-facing API.
*
* @internal
*/
function getNextChildId(owner) {
	return childId(owner, true);
}
/**
* The id a freshly-created node inherits: an explicit `options.id` wins;
* transparent nodes share their parent's id; otherwise the parent's next
* child id is consumed (or `undefined` outside an id-carrying tree).
*/
function inheritId(options, transparent, parent) {
	return options?.id ?? (transparent ? parent?.id : parent?.id != null ? getNextChildId(parent) : void 0);
}
/**
* Returns the *next* child id for `owner` without consuming it. Used by
* hydration plumbing to peek at the id a future child will receive.
*
* @internal
*/
function peekNextChildId(owner) {
	return childId(owner, false);
}
function formatId(prefix, id) {
	const num = id.toString(36), len = num.length - 1;
	return prefix + (len ? String.fromCharCode(64 + len) : "") + num;
}
/**
* Returns the currently-tracking observer (the computation that subscribes to
* reactive reads at this point), or `null` if reads here would be untracked.
* Used by reactive primitives that need to know whether they're inside a
* tracking scope. App code rarely needs this — see `getOwner()` for the
* lifecycle owner instead.
*
* @example
* ```ts
* // Library predicate: only register a hot-path subscription when the
* // caller is inside a tracking scope (memo / effect compute / JSX).
* function trackIfTracked(source: () => unknown) {
*   if (getObserver()) source();
* }
* ```
*/
function getObserver() {
	if (pendingCheckActive || latestReadActive) return PENDING_OWNER;
	return tracking ? context : null;
}
/**
* Returns the current reactive **owner** — the lifecycle node that the next
* `cleanup()` / `onCleanup()` / `createSignal()` etc. will be attached to.
*
* Returns `null` if called outside any owner. Capture the owner with
* `getOwner()` and re-enter it later with `runWithOwner(owner, fn)` to attach
* disposables created from a callback (event handler, async resolution, etc.)
* back to a component's lifecycle.
*
* @example
* ```ts
* function defer<T>(fn: () => T) {
*   const owner = getOwner();
*   queueMicrotask(() => runWithOwner(owner, fn));
* }
* ```
*/
function getOwner() {
	return context;
}
/**
* Low-level: registers `fn` as a disposal callback on the current owner.
* Most code should use `onCleanup()` from `solid-js`, which adds dev-mode
* checks. `cleanup()` is the unchecked primitive used by internals.
*/
function cleanup(fn) {
	if (!context) return fn;
	if (!context._disposal) context._disposal = fn;
	else if (Array.isArray(context._disposal)) context._disposal.push(fn);
	else context._disposal = [context._disposal, fn];
	return fn;
}
/**
* Returns `true` if the owner has been disposed (or marked zombie pending
* disposal). Pair with a captured owner to bail out of late callbacks whose
* surrounding component already unmounted.
*
* @example
* ```ts
* function onSettleSafe(fn: () => void) {
*   const owner = getOwner();
*   queueMicrotask(() => {
*     if (owner && isDisposed(owner)) return; // component unmounted; skip
*     runWithOwner(owner, fn);
*   });
* }
* ```
*/
function isDisposed(node) {
	return !!(node._flags & 96);
}
function disposeRootSelf(self = true) {
	disposeChildren(this, self);
}
/**
* Creates a fresh owner attached as a child of the current owner (or as a
* detached root if there is none). Used by framework internals to group
* cleanups; app code should use `createRoot()` (host a reactive scope outside
* a component) or `runWithOwner()` (re-enter a captured owner).
*
* @internal
*/
function createOwner(options) {
	const parent = context;
	const transparent = options?.transparent ?? false;
	const owner = {
		id: inheritId(options, transparent, parent),
		_config: transparent ? CONFIG_TRANSPARENT : 0,
		_root: true,
		_parentComputed: parent?._root ? parent._parentComputed : parent,
		_firstChild: null,
		_nextSibling: null,
		_prevSibling: null,
		_disposal: null,
		_queue: parent?._queue ?? globalQueue,
		_context: parent?._context || defaultContext,
		_childCount: 0,
		_x: null,
		_parent: parent,
		dispose: disposeRootSelf
	};
	if (parent && parent._config & CONFIG_CHILDREN_FORBIDDEN) {
		emitDiagnostic({
			code: "PRIMITIVE_IN_FORBIDDEN_SCOPE",
			kind: "lifecycle",
			severity: "error",
			message: PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE,
			ownerId: parent.id,
			ownerName: parent._name
		});
		throw new Error(PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE);
	}
	if (parent) {
		const lastChild = parent._firstChild;
		if (lastChild === null) parent._firstChild = owner;
		else {
			owner._nextSibling = lastChild;
			lastChild._prevSibling = owner;
			parent._firstChild = owner;
		}
	}
	DEV$1.hooks.onOwner?.(owner);
	return owner;
}
/**
* Creates a detached reactive root. The callback receives a `dispose()`
* function which, when called, tears down every signal, memo, effect, and
* `onCleanup` registered inside the root.
*
* Use this to host long-lived reactive scopes outside of a component (custom
* controllers, app bootstrapping, tests). Inside a component, prefer
* letting Solid's component lifecycle own things.
*
* @example
* ```ts
* const dispose = createRoot(dispose => {
*   const [n, setN] = createSignal(0);
*   createEffect(() => n(), value => console.log(value));
*   setInterval(() => setN(x => x + 1), 1000);
*   return dispose;
* });
*
* // Later, to tear everything down:
* dispose();
* ```
*
* @description https://docs.solidjs.com/reference/reactive-utilities/create-root
*/
function createRoot(init, options) {
	const owner = createOwner(options);
	return runWithOwner(owner, () => init(() => owner.dispose()));
}
function unlinkSubs(link) {
	unnoteGraphLink(link);
	const dep = link._dep;
	const nextDep = link._nextDep;
	const nextSub = link._nextSub;
	const prevSub = link._prevSub;
	if (nextSub !== null) nextSub._prevSub = prevSub;
	else dep._subsTail = prevSub;
	if (prevSub !== null) prevSub._nextSub = nextSub;
	else {
		dep._subs = nextSub;
		if (nextSub === null) {
			dep._x?._unobserved?.();
			const c = dep;
			c._fn && c._config & CONFIG_AUTO_DISPOSE && !(c._flags & REACTIVE_ZOMBIE) && !(c._statusFlags & STATUS_PENDING) && unobserved(c);
		}
	}
	return nextDep;
}
function trimStaleDeps(el) {
	const depsTail = el._depsTail;
	let toRemove = depsTail !== null ? depsTail._nextDep : el._deps;
	if (toRemove !== null) {
		do
			toRemove = unlinkSubs(toRemove);
		while (toRemove !== null);
		if (depsTail !== null) depsTail._nextDep = null;
		else el._deps = null;
	}
}
function clearDeps(el) {
	let dep = el._deps;
	if (!dep) return;
	do
		dep = unlinkSubs(dep);
	while (dep !== null);
	el._deps = null;
	el._depsTail = null;
}
function unobserved(el) {
	deleteFromHeap(el, queueFor(el));
	clearDeps(el);
	disposeChildren(el, true);
}
function link(dep, sub, pendingObserver = false) {
	const prevDep = sub._depsTail;
	if (prevDep !== null && prevDep._dep === dep) {
		prevDep._pendingObserver &&= pendingObserver;
		return;
	}
	let nextDep = null;
	const isRecomputing = sub._flags & REACTIVE_RECOMPUTING_DEPS;
	if (isRecomputing) {
		nextDep = prevDep !== null ? prevDep._nextDep : sub._deps;
		if (nextDep !== null && nextDep._dep === dep) {
			nextDep._gen = sub._depGen;
			sub._depsTail = nextDep;
			nextDep._pendingObserver = pendingObserver;
			return;
		}
	}
	const prevSub = dep._subsTail;
	if (prevSub !== null && prevSub._sub === sub && (!isRecomputing || prevSub._gen === sub._depGen)) {
		if (isRecomputing) prevSub._pendingObserver &&= pendingObserver;
		else prevSub._pendingObserver = pendingObserver;
		return;
	}
	const newLink = sub._depsTail = dep._subsTail = {
		_dep: dep,
		_sub: sub,
		_nextDep: nextDep,
		_prevSub: prevSub,
		_nextSub: null,
		_gen: sub._depGen,
		_pendingObserver: pendingObserver
	};
	if (prevDep !== null) prevDep._nextDep = newLink;
	else sub._deps = newLink;
	if (prevSub !== null) prevSub._nextSub = newLink;
	else dep._subs = newLink;
	bumpNotifyEpoch();
	noteGraphLink(dep, sub);
}
function addPendingSource(el, source) {
	if (el._x?._pendingSources?.has(source)) return false;
	(ext(el)._pendingSources ??= /* @__PURE__ */ new Set()).add(source);
	return true;
}
function removePendingSource(el, source) {
	if (!el._x?._pendingSources?.delete(source)) return false;
	if (el._x?._pendingSources.size === 0) {
		if (el._x !== null) el._x._pendingSources = void 0;
	}
	return true;
}
function clearPendingSources(el) {
	el._x?._pendingSources?.clear();
	if (el._x !== null) el._x._pendingSources = void 0;
}
function retryReaches(el, source) {
	for (let d = el._deps; d; d = d._nextDep) {
		const dep = d._dep._firewall || d._dep;
		if (dep === source || dep._x?._pendingSources?.has(source)) return true;
	}
	return false;
}
/**
* A loading-window node hit an unready source (sync throw in recompute, or a
* NotReadyError-rejected flight): register for the source's settle — the
* settlePendingSource walk runs off `_pendingSources` + `_blocked` alone —
* with NO read-visible pending status, no downstream propagation, no
* transition, no lane registration. Commit #0 keeps serving.
*/
function parkLoadingWindow(el, e) {
	ext(el)._blocked = true;
	if (e.source) addPendingSource(el, e.source);
	if (!(el._statusFlags & STATUS_ERROR)) setPendingError(el, e.source, e);
}
function setPendingError(el, source, error) {
	if (!source) {
		if (el._x !== null) el._x._error = null;
		return;
	}
	if (error instanceof NotReadyError && error.source === source) {
		ext(el)._error = error;
		return;
	}
	const current = el._x?._error;
	if (!(current instanceof NotReadyError) || current.source !== source) ext(el)._error = new NotReadyError(source);
}
function forEachDependent(el, fn) {
	for (let s = el._subs; s !== null; s = s._nextSub) fn(s._sub, s);
	for (let child = el._x?._child ?? null; child !== null; child = child._nextChild) for (let s = child._subs; s !== null; s = s._nextSub) fn(s._sub, s);
}
function releaseIfSettledUnobserved(node) {
	node._fn && node._config & CONFIG_AUTO_DISPOSE && !node._subs && !(node._flags & REACTIVE_ZOMBIE) && !(node._statusFlags & STATUS_PENDING) && unobserved(node);
}
function releaseSettledDependents(el) {
	let candidates;
	const visited = /* @__PURE__ */ new Set();
	const visit = (node) => {
		if (visited.has(node)) return;
		visited.add(node);
		if (!node._subs && node._config & CONFIG_AUTO_DISPOSE) (candidates ??= []).push(node);
		forEachDependent(node, visit);
	};
	forEachDependent(el, visit);
	if (candidates) for (const node of candidates) releaseIfSettledUnobserved(node);
}
function settleErroredDependents(el, error) {
	let scheduled = false;
	const visited = /* @__PURE__ */ new Set();
	const visit = (node) => {
		if (visited.has(node)) return;
		visited.add(node);
		if (node._x?._error === error) {
			enqueueSub(node);
			scheduled = true;
		}
		forEachDependent(node, visit);
	};
	forEachDependent(el, visit);
	if (scheduled) schedule();
}
function settlePendingSource(el) {
	let scheduled = false;
	let released;
	const visited = /* @__PURE__ */ new Set();
	const updateCompanions = GlobalQueue._updatePendingSignal;
	const settle = (node) => {
		if (visited.has(node) || !removePendingSource(node, el)) return;
		visited.add(node);
		node._time = clock;
		const remaining = node._x?._pendingSources?.values().next().value;
		const errored = node._statusFlags & STATUS_ERROR;
		if (remaining) {
			if (!errored) setPendingError(node, remaining);
			updateCompanions !== null && updateCompanions(node);
		} else {
			node._statusFlags &= -2;
			if (!errored) setPendingError(node);
			updateCompanions !== null && updateCompanions(node);
			if (node._x?._blocked) {
				enqueueSub(node);
				scheduled = true;
			}
			if (node._x !== null) node._x._blocked = false;
			if (!node._subs && node._config & CONFIG_AUTO_DISPOSE) (released ??= []).push(node);
		}
		forEachDependent(node, settle);
	};
	forEachDependent(el, settle);
	if (released) for (const node of released) releaseIfSettledUnobserved(node);
	if (scheduled) schedule();
}
function isThenable(value) {
	return value != null && typeof value === "object" && typeof value.then === "function";
}
function handleAsync(el, result, setter) {
	let iterator = false;
	let thenable = false;
	if (typeof result === "object" && result !== null) untrack(() => {
		iterator = result[Symbol.asyncIterator];
		thenable = !iterator && isThenable(result);
	});
	if (!thenable && !iterator) {
		if (el._x !== null) el._x._inFlight = null;
		el._loading = false;
		return result;
	}
	if (el._config & CONFIG_SYNC) {
		const message = `[SYNC_NODE_RECEIVED_ASYNC] A computed/effect created with \`sync: true\` returned ${thenable ? "a Promise" : "an AsyncIterable"}. The value would be stored as-is and never awaited in production; remove \`sync: true\` to use async-aware behavior, or unwrap the value before returning.`;
		emitDiagnostic({
			code: "SYNC_NODE_RECEIVED_ASYNC",
			kind: "lifecycle",
			severity: "error",
			message,
			ownerId: el.id,
			ownerName: el._name
		});
		throw new Error(message);
	}
	ext(el)._inFlight = result;
	let syncValue;
	const settleTransition = () => {
		const transition = resolveTransition(el);
		if (transition && el._statusFlags & STATUS_UNINITIALIZED && !currentTransition(transition)._asyncReporters.has(el)) {
			el._transition = null;
			return;
		}
		globalQueue.initTransition(transition);
	};
	const handleError = (error) => {
		if (el._x?._inFlight !== result) return;
		let stillPending = error instanceof NotReadyError;
		if (stillPending && !retryReaches(el, error.source)) {
			stillPending = false;
			error = /* @__PURE__ */ new Error("Read of an unresolved async source after an `await`. Reads inside async computations only register as dependencies before the first `await`; a source first read after it cannot retry when it settles. Read it before the first `await` (or restructure so the value is an input).");
		}
		if (stillPending && el._loading) {
			if (el._x !== null) el._x._inFlight = null;
			parkLoadingWindow(el, error);
			el._time = clock;
			return;
		}
		settleTransition();
		notifyStatus(el, stillPending ? STATUS_PENDING : STATUS_ERROR, error);
		el._time = clock;
		if (!stillPending) releaseSettledDependents(el);
	};
	const asyncWrite = (value, then) => {
		if (el._x?._inFlight !== result) return;
		if (el._flags & 130) return;
		settleTransition();
		const wasUninitialized = !!(el._statusFlags & STATUS_UNINITIALIZED);
		trimStaleDeps(el);
		clearStatus(el);
		const lane = resolveLane(el);
		if (lane) lane._pendingAsync.delete(el);
		if (attrHooks !== null) attrHooks.asyncStart(el);
		if (setter) {
			setter(value);
			if (wasUninitialized) clearStatus(el, true);
		} else if (el._x?._overrideValue !== void 0) {
			if (el._pendingValue === NOT_PENDING) queuePendingNode(el);
			el._pendingValue = value;
			GlobalQueue._syncCompanions !== null && GlobalQueue._syncCompanions(el, value);
			if (!hasActiveOverride$1(el)) {
				if (attrHooks !== null) attrHooks.asyncEnd(el, void 0, value, true);
				insertSubs(el);
			}
			el._time = clock;
		} else if (lane) {
			const isEffect = el._type;
			const prevValue = el._value;
			const equals = el._equals;
			try {
				if (!isEffect && wasUninitialized || !equals || !equals(value, prevValue)) {
					el._value = value;
					el._time = clock;
					GlobalQueue._syncCompanions !== null && GlobalQueue._syncCompanions(el, value);
					insertSubs(el, true);
				}
			} catch (e) {
				notifyStatus(el, STATUS_ERROR, e);
			}
			if (attrHooks !== null) attrHooks.asyncEnd(el, prevValue, value, true);
		} else {
			try {
				setSignal(el, () => value);
			} catch (e) {
				notifyStatus(el, STATUS_ERROR, e);
			}
			if (attrHooks !== null) attrHooks.asyncEnd(el, void 0, value, false);
		}
		if (el._pendingValue === NOT_PENDING) el._loading = false;
		settlePendingSource(el);
		schedule();
		flush();
		then?.();
	};
	const settleAutodispose = () => {
		if (el._config & CONFIG_AUTO_DISPOSE && !el._subs && !(el._statusFlags & STATUS_PENDING)) {
			unobserved(el);
			return true;
		}
		return false;
	};
	const consumeIterator = (source, registerClose) => {
		const it = source[Symbol.asyncIterator]();
		let hadValue = false;
		let completed = false;
		let initialRead = !registerClose;
		const close = () => {
			if (completed) return;
			completed = true;
			try {
				const returned = it.return?.();
				if (isThenable(returned)) returned.then(void 0, () => {});
			} catch {}
		};
		registerClose ? registerClose(close) : cleanup(close);
		const iterateOrRelease = () => {
			if (!settleAutodispose()) iterate();
		};
		const iterate = () => {
			let syncResult, syncError, resolved = false, rejected = false, isSync = true;
			const step = it.next();
			(isThenable(step) ? step : { then: (onSettle) => void onSettle(step) }).then((r) => {
				if (isSync && initialRead) {
					syncResult = r;
					resolved = true;
					if (r.done) completed = true;
				} else if (el._x?._inFlight !== result) return;
				else if (!r.done) {
					hadValue = true;
					asyncWrite(r.value, iterateOrRelease);
				} else {
					completed = true;
					if (hadValue) {
						schedule();
						flush();
					} else asyncWrite(void 0);
					settleAutodispose();
				}
			}, (e) => {
				if (isSync && initialRead) {
					syncError = e;
					rejected = true;
				} else if (el._x?._inFlight === result) {
					completed = true;
					handleError(e);
					settleAutodispose();
				}
			});
			isSync = false;
			if (rejected) {
				completed = true;
				handleError(syncError);
				if (initialRead) throw syncError;
				return true;
			}
			if (resolved && !syncResult.done) {
				syncValue = syncResult.value;
				hadValue = true;
				return iterate();
			}
			return resolved && syncResult.done;
		};
		const immediatelyDone = iterate();
		initialRead = false;
		return hadValue || immediatelyDone;
	};
	let liveLanded = null;
	const flattenIfIterable = (value, registerClose) => {
		let innerIterator = false;
		if (typeof value === "object" && value !== null) untrack(() => {
			innerIterator = value[Symbol.asyncIterator];
		});
		if (!innerIterator) return false;
		const landed = consumeIterator(value, registerClose);
		if (!registerClose) liveLanded = landed;
		return true;
	};
	if (thenable) {
		let resolved = false, rejected = false, syncError, isSync = true;
		const registerDeferredClose = (fn) => {
			if (!el._disposal) el._disposal = fn;
			else if (Array.isArray(el._disposal)) el._disposal.push(fn);
			else el._disposal = [el._disposal, fn];
		};
		result.then((v) => {
			if (isSync) {
				syncValue = v;
				resolved = true;
			} else if (el._x?._inFlight === result && !(el._flags & REACTIVE_DISPOSED) && flattenIfIterable(v, registerDeferredClose));
			else {
				asyncWrite(v);
				settleAutodispose();
			}
		}, (e) => {
			if (isSync) {
				syncError = e;
				rejected = true;
			} else {
				handleError(e);
				settleAutodispose();
			}
		});
		isSync = false;
		if (rejected) {
			handleError(syncError);
			throw syncError;
		} else if (!resolved) {
			if (el._loading) return el._value;
			globalQueue.initTransition(resolveTransition(el));
			throw new NotReadyError(context);
		} else if (!flattenIfIterable(syncValue)) el._loading = false;
	}
	if (iterator) flattenIfIterable(result);
	if (liveLanded !== null) {
		if (!liveLanded) {
			if (el._loading) return el._value;
			globalQueue.initTransition(resolveTransition(el));
			throw new NotReadyError(context);
		}
		el._loading = false;
	}
	return syncValue;
}
function clearStatus(el, clearUninitialized = false) {
	if (el._x?._pendingSources) clearPendingSources(el);
	if (el._x?._blocked) {
		if (el._x !== null) el._x._blocked = false;
	}
	if (el._x !== null) el._x._reask = false;
	el._statusFlags = clearUninitialized ? 0 : el._statusFlags & STATUS_UNINITIALIZED;
	if (el._x?._error) setPendingError(el);
	if (el._x?._pendingSignal || el._x?._latestValueComputed) GlobalQueue._updatePendingSignal(el);
	if (el._x?._child && el._config & CONFIG_CHILD_COMPANIONS && GlobalQueue._updateChildCompanions !== null) GlobalQueue._updateChildCompanions(el);
	if (el._x?._notifyStatus) el._x._notifyStatus.call(el);
}
function notifyStatus(el, status, error, blockStatus, lane) {
	if (status === STATUS_ERROR && !(error instanceof StatusError) && !(error instanceof NotReadyError)) error = new StatusError(el, error);
	const pendingSource = status === STATUS_PENDING && error instanceof NotReadyError ? error.source : void 0;
	const isSource = pendingSource === el;
	const isOptimisticBoundary = status === STATUS_PENDING && el._x?._overrideValue !== void 0 && !isSource;
	const startsBlocking = isOptimisticBoundary && hasActiveOverride$1(el);
	if (!blockStatus) {
		if (status === STATUS_PENDING && pendingSource) {
			addPendingSource(el, pendingSource);
			el._statusFlags = STATUS_PENDING | el._statusFlags & STATUS_UNINITIALIZED;
			setPendingError(el, pendingSource, error);
		} else {
			clearPendingSources(el);
			el._statusFlags = status | (status !== STATUS_ERROR ? el._statusFlags & STATUS_UNINITIALIZED : 0);
			ext(el)._error = error;
		}
		GlobalQueue._updatePendingSignal !== null && GlobalQueue._updatePendingSignal(el);
		if (el._x?._child && el._config & CONFIG_CHILD_COMPANIONS && GlobalQueue._updateChildCompanions !== null) GlobalQueue._updateChildCompanions(el);
	}
	if (lane && !blockStatus) assignOrMergeLane(el, lane);
	const downstreamBlockStatus = blockStatus || startsBlocking;
	const downstreamLane = blockStatus || isOptimisticBoundary ? void 0 : lane;
	if (el._x?._notifyStatus) {
		if (blockStatus && status === STATUS_PENDING) return;
		if (downstreamBlockStatus) el._x._notifyStatus.call(el, status, error);
		else el._x._notifyStatus.call(el);
		return;
	}
	forEachDependent(el, (sub, link) => {
		sub._time = clock;
		if (status === STATUS_PENDING && pendingSource && !sub._x?._pendingSources?.has(pendingSource) || status !== STATUS_PENDING && (sub._x?._error !== error || sub._x?._pendingSources)) {
			if (link._pendingObserver && status !== STATUS_PENDING && !(error instanceof NotReadyError)) {
				enqueueSub(sub);
				schedule();
				return;
			}
			if (!downstreamBlockStatus && !sub._transition) queuePendingNode(sub);
			notifyStatus(sub, status, error, downstreamBlockStatus, downstreamLane);
		}
	});
}
GlobalQueue._update = recompute;
GlobalQueue._dispose = disposeChildren;
var PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE = "[PRIMITIVE_IN_FORBIDDEN_SCOPE] Cannot create reactive primitives inside createTrackedEffect or owner-backed onSettled";
var REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE = "[REACTIVE_WRITE_IN_OWNED_SCOPE] Writing to reactive state inside an owned scope (component, computation) is not allowed. Move the write outside or set the `ownedWrite` option if this is intentional.";
var REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE = "[REACTIVE_WRITE_IN_OWNED_SCOPE] Calling refresh() inside an owned scope (component, computation) is not allowed. Move the invalidation outside pure computation.";
var tracking = false;
/** @internal verdict-module glue */
function setPendingCheckActive(v) {
	pendingCheckActive = v;
}
/** @internal verdict-module glue */
function setLatestReadActive(v) {
	latestReadActive = v;
}
/** @internal verdict-module glue */
function setContextInternal(v) {
	context = v;
}
var stale = false;
var pendingCheckActive = false;
var latestReadActive = false;
var context = null;
var currentOptimisticLane = null;
var snapshotCaptureActive = false;
var snapshotSources = null;
function ownerInSnapshotScope(owner) {
	while (owner) {
		if (owner._snapshotScope) return true;
		owner = owner._parent;
	}
	return false;
}
function setSnapshotCapture(active) {
	snapshotCaptureActive = active;
	if (active && !snapshotSources) snapshotSources = /* @__PURE__ */ new Set();
}
function markSnapshotScope(owner) {
	owner._snapshotScope = true;
}
function releaseSnapshotScope(owner) {
	owner._snapshotScope = false;
	releaseSubtree(owner);
	schedule();
}
function releaseSubtree(owner) {
	let child = owner._firstChild;
	while (child) {
		if (child._snapshotScope) {
			child = child._nextSibling;
			continue;
		}
		if (child._fn) {
			const comp = child;
			comp._config &= -9;
			if (comp._flags & REACTIVE_SNAPSHOT_STALE) {
				comp._flags &= -257;
				comp._flags |= REACTIVE_DIRTY;
				if (dirtyQueue._min > comp._height) dirtyQueue._min = comp._height;
				insertIntoHeap(comp, dirtyQueue);
			}
		}
		releaseSubtree(child);
		child = child._nextSibling;
	}
}
function clearSnapshots() {
	if (snapshotSources) {
		for (const source of snapshotSources) {
			delete source._x?._snapshotValue;
			if (source[STORE_SNAPSHOT_PROPS] !== void 0) source[STORE_SNAPSHOT_PROPS] = void 0;
		}
		snapshotSources = null;
	}
	snapshotCaptureActive = false;
}
function recompute(el, create = false) {
	bumpNotifyEpoch();
	const isEffect = el._type;
	let devChanged = false;
	if (attrHooks !== null) attrHooks.recomputeStart(el, create);
	if (!create) {
		if (el._transition && (!isEffect || activeTransition) && activeTransition !== el._transition) globalQueue.initTransition(el._transition);
		deleteFromHeap(el, queueFor(el));
		if (el._x !== null) el._x._inFlight = null;
		if (el._transition || isEffect === EFFECT_TRACKED) disposeChildren(el);
		else if (el._firstChild !== null || el._disposal !== null) {
			markDisposal(el);
			const x = ext(el);
			x._pendingDisposal = el._disposal;
			x._pendingFirstChild = el._firstChild;
			el._disposal = null;
			el._firstChild = null;
			el._childCount = 0;
			clearSignals(el);
		} else clearSignals(el);
	}
	let isOptimisticDirty = !!(el._flags & REACTIVE_OPTIMISTIC_DIRTY);
	const hasOverride = (el._config & CONFIG_OPTIMISTIC) !== 0 && el._x?._overrideValue !== NOT_PENDING && el._x?._overrideValue !== void 0;
	const wasUninitialized = !!(el._statusFlags & STATUS_UNINITIALIZED);
	const outgoingError = el._statusFlags & STATUS_ERROR ? el._x?._error : void 0;
	const hadReask = (el._flags & REACTIVE_REASK) !== 0;
	const wasLoading = el._loading;
	const oldcontext = context;
	context = el;
	el._depsTail = null;
	el._depGen++;
	el._flags = REACTIVE_RECOMPUTING_DEPS;
	el._time = clock;
	let value = el._pendingValue === NOT_PENDING ? el._value : el._pendingValue;
	let oldHeight = el._height;
	let missedWake = false;
	let prevTracking = tracking;
	let prevLane = currentOptimisticLane;
	let prevStrictRead = false;
	prevStrictRead = strictRead;
	strictRead = false;
	tracking = true;
	const prevLatestRead = latestReadActive;
	latestReadActive = false;
	if (isOptimisticDirty) {
		const lane = GlobalQueue._recomputeLane(el, true);
		if (lane) currentOptimisticLane = lane;
		else if (lane === false) isOptimisticDirty = false;
	} else if (activeTransition && !create && activeTransition._optimisticNodes.length) {
		const lane = GlobalQueue._recomputeLane(el, false);
		if (lane) {
			isOptimisticDirty = true;
			currentOptimisticLane = lane;
		}
	}
	const isStaleEffect = isEffect && isEffect !== EFFECT_USER;
	const prevStale = stale;
	if (isStaleEffect) stale = true;
	try {
		{
			const prevInFlight = el._x?._inFlight;
			const fnResult = el._fn(value);
			const isAsyncResult = typeof fnResult === "object" && fnResult !== null;
			const inFlightChanged = el._x?._inFlight !== prevInFlight;
			value = inFlightChanged || !isAsyncResult ? fnResult : handleAsync(el, fnResult);
			if (!inFlightChanged && !isAsyncResult) {
				if (el._x !== null) el._x._inFlight = null;
				el._loading = false;
			}
		}
		if (el._statusFlags !== 0 || el._x !== null) clearStatus(el, create);
		if (el._config & CONFIG_HAS_LANE && el._x?._optimisticLane) GlobalQueue._laneAsyncSettled(el);
	} catch (e) {
		const notReady = e instanceof NotReadyError;
		if (notReady && el._loading) parkLoadingWindow(el, e);
		else {
			if (notReady && currentOptimisticLane) GlobalQueue._laneAsyncPending(el);
			let reaskChanged = false;
			if (notReady) {
				ext(el)._blocked = true;
				if (GlobalQueue._applyReask !== null) reaskChanged = GlobalQueue._applyReask(el, hadReask);
			}
			notifyStatus(el, notReady ? STATUS_PENDING : STATUS_ERROR, e, void 0, notReady ? el._x?._optimisticLane : void 0);
			if (reaskChanged) GlobalQueue._repollVerdicts(el);
		}
	} finally {
		tracking = prevTracking;
		latestReadActive = prevLatestRead;
		strictRead = prevStrictRead;
		if (isStaleEffect) stale = prevStale;
		missedWake = (el._flags & REACTIVE_MISSED_WAKE) !== 0;
		el._flags = REACTIVE_NONE | (create ? el._flags & REACTIVE_SNAPSHOT_STALE : 0);
		context = oldcontext;
	}
	if (!el._x?._error) {
		trimStaleDeps(el);
		const compareValue = hasOverride ? unwrapOverride(el._x?._overrideValue) : el._pendingValue === NOT_PENDING ? el._value : el._pendingValue;
		let valueChanged = false;
		try {
			valueChanged = !isEffect && wasUninitialized || !el._equals || !el._equals(compareValue, value);
		} catch (e) {
			notifyStatus(el, STATUS_ERROR, e);
		}
		if (attrHooks !== null) {
			devChanged = valueChanged && !el._x?._error;
			if (devChanged && !isEffect && !create) attrHooks.derivedChanged(el);
		}
		if (isEffect && valueChanged) {
			el._modified = !el._x?._error;
			if (!create) el._queue.enqueue(isEffect, el._boundRunEffect ??= GlobalQueue._runEffect.bind(null, el));
		}
		if (el._x?._error);
		else if (valueChanged) {
			const prevVisible = hasOverride ? el._x?._overrideValue : void 0;
			if (create || isEffect && (activeTransition !== el._transition || activeTransition === null) || isOptimisticDirty) {
				el._value = value;
				if (hasOverride && isOptimisticDirty) {
					ext(el)._overrideValue = value === void 0 ? OVERRIDE_UNDEFINED : value;
					el._pendingValue = NOT_PENDING;
				}
			} else {
				el._pendingValue = value;
				if (wasLoading) el._loading = true;
				if ((activeTransition || el._transition) && GlobalQueue._syncCompanions !== null) GlobalQueue._syncCompanions(el, value);
			}
			if (el._subs !== null && (!hasOverride || isOptimisticDirty || el._x?._overrideValue !== prevVisible)) insertSubs(el, isOptimisticDirty || hasOverride);
		} else if (hasOverride) {
			if (el._pendingValue === NOT_PENDING) queuePendingNode(el);
			el._pendingValue = value;
			if (wasLoading) el._loading = true;
		} else if (el._height != oldHeight) for (let s = el._subs; s !== null; s = s._nextSub) insertIntoHeapHeight(s._sub, queueFor(s._sub));
		if (outgoingError !== void 0 && !valueChanged && !el._x?._error) settleErroredDependents(el, outgoingError);
	}
	if (attrHooks !== null) attrHooks.recomputeEnd(el, create, devChanged, isOptimisticDirty || currentOptimisticLane !== null, activeTransition !== null || el._transition !== null, el._pendingValue !== NOT_PENDING);
	currentOptimisticLane = prevLane;
	(el._pendingValue !== NOT_PENDING || el._x !== null && (el._x._pendingFirstChild !== null || el._x._pendingDisposal !== null) || el._statusFlags & 5) && (!create || el._statusFlags & STATUS_PENDING) && (!el._transition || hasOverride) && queuePendingNode(el);
	el._transition && isEffect && activeTransition !== el._transition && runInTransition(el._transition, () => recompute(el));
	if (missedWake) {
		enqueueSub(el);
		schedule();
	}
}
function updateIfNecessary(el) {
	if (el._flags & REACTIVE_RECOMPUTING_DEPS) return;
	if (el._flags & REACTIVE_CHECK) for (let d = el._deps; d; d = d._nextDep) {
		const dep1 = d._dep;
		const dep = dep1._firewall || dep1;
		if (dep._fn) updateIfNecessary(dep);
		if (el._flags & REACTIVE_DIRTY) break;
	}
	if (el._flags & 130 || el._x?._error && el._time < clock && !el._x?._inFlight) recompute(el);
	el._flags = el._flags & 280;
}
function computed(fn, options) {
	const transparent = options?.transparent ?? false;
	const loading = options !== null && typeof options === "object" && "loadingValue" in options;
	const self = {
		id: inheritId(options, transparent, context),
		_config: (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (!context || options?.lazy ? CONFIG_AUTO_DISPOSE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
		_equals: options?.equals != null ? options.equals : isEqual,
		_disposal: null,
		_queue: context?._queue ?? globalQueue,
		_context: context?._context ?? defaultContext,
		_childCount: 0,
		_fn: fn,
		_value: loading ? options.loadingValue : void 0,
		_height: 0,
		_nextHeap: void 0,
		_prevHeap: null,
		_deps: null,
		_depsTail: null,
		_depGen: 0,
		_subs: null,
		_subsTail: null,
		_parent: context,
		_nextSibling: null,
		_prevSibling: null,
		_firstChild: null,
		_flags: options?.lazy ? REACTIVE_LAZY : REACTIVE_NONE,
		_statusFlags: loading ? 0 : STATUS_UNINITIALIZED,
		_time: clock,
		_pendingValue: NOT_PENDING,
		_transition: null,
		_notifiedAt: -1,
		_loading: loading,
		_x: null
	};
	self._name = options?.name ?? "computed";
	if (options?.unobserved) ext(self)._unobserved = options.unobserved;
	setupComputedNode(self, options);
	return self;
}
/** Lazily allocate a node's cold extension (ONE shape for signals and
* computeds — `_x` access stays monomorphic). Installers write through
* this; hot paths read `el._x?._field` gated by the _config presence bits.
* Never call ext() just to store a field's default. */
function ext(el) {
	return el._x ??= {
		_overrideValue: void 0,
		_overrideOwner: void 0,
		_optimisticLane: void 0,
		_pendingSignal: void 0,
		_latestValueComputed: void 0,
		_parentSource: void 0,
		_affectsCount: 0,
		_inFlight: null,
		_error: void 0,
		_blocked: void 0,
		_pendingSources: void 0,
		_notifyStatus: void 0,
		_reask: false,
		_child: null,
		_unobserved: void 0,
		_snapshotValue: void 0,
		_pendingDisposal: null,
		_pendingFirstChild: null,
		_companionChildren: void 0
	};
}
/**
* Build an Effect node with all effect-specific fields baked into a single object literal,
* so V8 sees the full hidden class shape at construction time. Effects always run in lazy
* mode (recompute is called explicitly by `effect()`), so we hardcode the lazy bits and skip
* the auto-dispose CONFIG bit (effect() previously cleared it post-construction).
*/
function createEffectNode(fn, effectFn, errorFn, type, notifyStatus, options) {
	const transparent = options?.transparent ?? false;
	const self = {
		id: inheritId(options, transparent, context),
		_config: (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
		_equals: false,
		_disposal: null,
		_queue: context?._queue ?? globalQueue,
		_context: context?._context ?? defaultContext,
		_childCount: 0,
		_fn: fn,
		_value: void 0,
		_height: 0,
		_nextHeap: void 0,
		_prevHeap: null,
		_deps: null,
		_depsTail: null,
		_depGen: 0,
		_subs: null,
		_subsTail: null,
		_parent: context,
		_nextSibling: null,
		_prevSibling: null,
		_firstChild: null,
		_flags: REACTIVE_LAZY,
		_statusFlags: STATUS_UNINITIALIZED,
		_time: clock,
		_pendingValue: NOT_PENDING,
		_transition: null,
		_notifiedAt: -1,
		_loading: false,
		_modified: false,
		_prevValue: void 0,
		_effectFn: effectFn,
		_errorFn: errorFn,
		_cleanup: void 0,
		_type: type,
		_x: null
	};
	self._name = options?.name ?? "effect";
	if (notifyStatus !== void 0) ext(self)._notifyStatus = notifyStatus;
	if (options?.unobserved) ext(self)._unobserved = options.unobserved;
	setupComputedNode(self, lazyOptions);
	return self;
}
var lazyOptions = { lazy: true };
function setupComputedNode(self, options) {
	self._prevHeap = self;
	const parent = context?._root ? context._parentComputed : context;
	if (context && context._config & CONFIG_CHILDREN_FORBIDDEN) {
		emitDiagnostic({
			code: "PRIMITIVE_IN_FORBIDDEN_SCOPE",
			kind: "lifecycle",
			severity: "error",
			message: PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE,
			ownerId: context.id,
			ownerName: context._name
		});
		throw new Error(PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE);
	}
	if (context) {
		const lastChild = context._firstChild;
		if (lastChild === null) context._firstChild = self;
		else {
			self._nextSibling = lastChild;
			lastChild._prevSibling = self;
			context._firstChild = self;
		}
	}
	DEV$1.hooks.onOwner?.(self);
	if (parent) self._height = parent._height + 1;
	if (GlobalQueue._wireExternalSource !== null) GlobalQueue._wireExternalSource(self);
	!options?.lazy && recompute(self, true);
	if (snapshotCaptureActive && !options?.lazy) {
		if (!(self._statusFlags & STATUS_PENDING) && !(self._config & CONFIG_NO_SNAPSHOT)) {
			ext(self)._snapshotValue = self._value === void 0 ? NO_SNAPSHOT : self._value;
			self._config |= CONFIG_HAS_SNAPSHOT;
			snapshotSources.add(self);
		}
	}
}
function signal(v, options, firewall = null) {
	const s = {
		_equals: options?.equals != null ? options.equals : isEqual,
		_config: (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0),
		_value: v,
		_subs: null,
		_subsTail: null,
		_time: clock,
		_firewall: firewall,
		_nextChild: firewall?._x?._child || null,
		_pendingValue: NOT_PENDING,
		_transition: null,
		_notifiedAt: -1,
		_x: null
	};
	s._name = options?.name ?? "signal";
	s._internal = !!firewall;
	if (options?.unobserved) ext(s)._unobserved = options.unobserved;
	if (firewall) {
		ext(firewall)._child = s;
		firewall._config |= CONFIG_FW_CHILDREN;
	}
	if (snapshotCaptureActive && !(s._config & CONFIG_NO_SNAPSHOT) && !((firewall?._statusFlags ?? 0) & STATUS_PENDING)) {
		ext(s)._snapshotValue = v === void 0 ? NO_SNAPSHOT : v;
		s._config |= CONFIG_HAS_SNAPSHOT;
		snapshotSources.add(s);
	}
	return s;
}
function optimisticSignal(v, options) {
	const s = signal(v, options);
	ext(s)._overrideValue = NOT_PENDING;
	s._config |= CONFIG_OPTIMISTIC;
	return s;
}
function optimisticComputed(fn, options) {
	const c = computed(fn, options);
	ext(c)._overrideValue = NOT_PENDING;
	c._config |= CONFIG_OPTIMISTIC;
	return c;
}
function isEqual(a, b) {
	return a === b;
}
/**
* When set to a component name string, any reactive read that is not inside a nested tracking
* scope will log a dev-mode warning. Managed automatically by `untrack(fn, strictReadLabel)`.
*/
var strictRead = false;
function setStrictRead(v) {
	const prev = strictRead;
	strictRead = v;
	return prev;
}
/**
* Runs `fn` outside of any reactive tracking — reads inside `fn` will not
* subscribe the current scope. Returns whatever `fn` returns.
*
* Use `untrack` inside a memo or effect when you need to read a signal once
* without making the surrounding computation depend on its future changes.
*
* Pass a `strictReadLabel` string to enable a dev-mode warning: any reactive
* read inside `fn` that isn't inside a nested tracking scope will log a
* warning naming the label.
*
* @example
* ```ts
* createEffect(
*   () => trigger(),                 // tracks `trigger` only
*   () => {
*     const snapshot = untrack(() => state); // read once, untracked
*     log(snapshot);
*   }
* );
* ```
*/
function untrack(fn, strictReadLabel) {
	if (GlobalQueue._externalUntrack === null && !tracking && !strictRead && !strictReadLabel) return fn();
	const prevTracking = tracking;
	const prevStrictRead = strictRead;
	tracking = false;
	strictRead = strictReadLabel || false;
	try {
		if (GlobalQueue._externalUntrack !== null) return GlobalQueue._externalUntrack(fn);
		return fn();
	} finally {
		tracking = prevTracking;
		strictRead = prevStrictRead;
	}
}
/**
* Bring a computed to a readable state: lazy/disposed nodes are (re)computed;
* an isPending() probe (`refresh`) additionally pulls the node fully up to
* date so its status flags reflect the current graph.
*/
function prepareComputed(comp, refresh) {
	if (comp._flags & REACTIVE_LAZY) {
		comp._flags &= -513;
		recompute(comp, true);
	} else if (comp._flags & REACTIVE_DISPOSED) {
		if (comp._config & CONFIG_AUTO_DISPOSE) recompute(comp, true);
	} else if (refresh) updateIfNecessary(comp);
}
/**
* Sentinel returned by readNodeFast when the plain-signal fast path does not
* apply and the caller must fall back to the full read().
*/
var READ_SLOW = Symbol("read-slow");
/**
* read()'s plain-signal fast path as a standalone entry for hot callers
* (store traps). Safe to substitute for read() only because the bail
* conditions mirror read()'s prelude and fast-path guard exactly: the
* latestRead and pendingCheck windows run side-effectful hooks before the
* fast path, `_fn` nodes need prepareComputed, and firewall / override /
* snapshot / transition / lane / dev-strictRead state all take the full
* resolution. Anything slow returns READ_SLOW; the caller then calls read().
*/
function readNodeFast(el) {
	if (latestReadActive || pendingCheckActive || el._fn || el._firewall || el._x?._overrideValue !== void 0 || el._x?._snapshotValue !== void 0 || activeTransition !== null || currentOptimisticLane !== null || snapshotCaptureActive || strictRead) return READ_SLOW;
	let c = context;
	if (c?._root) c = c._parentComputed;
	if (c && tracking) link(el, c);
	return !c || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN ? el._value : el._pendingValue;
}
function read(el) {
	if (latestReadActive) return GlobalQueue._latestRead(el);
	let c = context;
	if (c?._root) c = c._parentComputed;
	const computed = el;
	const firewall = el._firewall;
	const owner = firewall || el;
	if (pendingCheckActive) GlobalQueue._pendingCheck(el, c, owner, firewall);
	else if (typeof computed._fn === "function") prepareComputed(el, false);
	if (!computed._fn && owner === el && el._x?._overrideValue === void 0 && el._x?._snapshotValue === void 0 && activeTransition === null && currentOptimisticLane === null && !snapshotCaptureActive && !strictRead) {
		if (c && tracking) link(el, c);
		return !c || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN ? el._value : el._pendingValue;
	}
	if (strictRead && !pendingCheckActive && owner._statusFlags & STATUS_PENDING) throwPendingUntrackedRead(strictRead, {
		ownerId: c?.id,
		ownerName: c?._name,
		nodeName: owner?._name
	});
	if (c && tracking) {
		link(el, c, pendingCheckActive);
		if (owner._fn) {
			const elQueue = queueFor(el);
			if (owner._height >= elQueue._min) {
				markNode(c);
				markHeap(elQueue);
				updateIfNecessary(owner);
			}
			const height = owner._height;
			if (height >= c._height && el._parent !== c) c._height = height + 1;
		}
	}
	if (owner._statusFlags & STATUS_PENDING) {
		if (c && !(stale && owner._transition && activeTransition !== owner._transition)) {
			if (c && c._config & CONFIG_CHILDREN_FORBIDDEN) {
				const message = "[PENDING_ASYNC_FORBIDDEN_SCOPE] Reading a pending async value inside createTrackedEffect or onSettled will throw. Use createEffect instead which supports async-aware reactivity.";
				emitDiagnostic({
					code: "PENDING_ASYNC_FORBIDDEN_SCOPE",
					kind: "async",
					severity: "warn",
					message,
					ownerId: c.id,
					ownerName: c._name,
					nodeName: owner?._name
				});
				console.warn(message);
			}
			if (currentOptimisticLane === null || GlobalQueue._laneSuspends(owner)) {
				if (!tracking && el !== c) link(el, c);
				throw owner._x?._error;
			}
		} else if (c && owner._statusFlags & STATUS_UNINITIALIZED) {
			if (!tracking && el !== c) link(el, c);
			throw owner._x?._error;
		} else if (!c && owner._statusFlags & STATUS_UNINITIALIZED) throw owner._x?._error;
	}
	if (owner._fn && owner._statusFlags & STATUS_ERROR) if (tracking && !pendingCheckActive && owner._time < clock) {
		recompute(owner);
		return read(el);
	} else throw owner._x?._error;
	if (snapshotCaptureActive && c && c._config & CONFIG_IN_SNAPSHOT_SCOPE) {
		const sv = el._x?._snapshotValue;
		if (sv !== void 0) {
			const snapshot = sv === NO_SNAPSHOT ? void 0 : sv;
			if ((el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value) !== snapshot) c._flags |= REACTIVE_SNAPSHOT_STALE;
			return snapshot;
		}
	}
	if (strictRead) warnStrictReadUntracked(strictRead, {
		ownerId: c?.id,
		ownerName: c?._name,
		nodeName: owner?._name
	});
	if (el._x?._overrideValue !== void 0 && el._x?._overrideValue !== NOT_PENDING) return unwrapOverride(el._x?._overrideValue);
	if (currentOptimisticLane !== null && activeTransition !== null && c !== null && GlobalQueue._gatedRead(el, owner, c)) return el._value;
	const value = !c || currentOptimisticLane !== null && GlobalQueue._laneReadsCommitted(el, owner, c) || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN || stale && el._transition && activeTransition !== el._transition ? el._value : el._pendingValue;
	if (pendingCheckActive) GlobalQueue._recordFresh(el, value);
	if (!c && owner === el && typeof computed._fn === "function" && el._config & CONFIG_AUTO_DISPOSE && !(owner._statusFlags & STATUS_PENDING) && !el._subs) unobserved(el);
	return value;
}
/**
* Store-rewrite setter guard: the rewrite parks writes in a pending backing
* (no setSignal at write time), so the owned-scope write protection must
* fire at the setter entry instead. Mirrors setSignal's guard condition
* minus the node-specific exemptions (ownedWrite/firewall), which don't
* apply to plain store setters.
*/
function devGuardStoreSetterWrite() {
	if (context && !context._root && !(context._config & CONFIG_CHILDREN_FORBIDDEN)) {
		emitDiagnostic({
			code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
			kind: "write",
			severity: "error",
			message: REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE,
			ownerId: context.id,
			ownerName: context._name,
			data: { operation: "setStore" }
		});
		throw new Error(REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE);
	}
}
function setSignal(el, v) {
	if (!(el._config & CONFIG_OWNED_WRITE) && !(context && context._config & CONFIG_CHILDREN_FORBIDDEN) && context && el._firewall !== context) {
		emitDiagnostic({
			code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
			kind: "write",
			severity: "error",
			message: REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE,
			ownerId: context.id,
			ownerName: context._name,
			nodeName: el._name,
			data: { operation: "setSignal" }
		});
		throw new Error(REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE);
	}
	if (el._transition && activeTransition !== el._transition) globalQueue.initTransition(el._transition);
	if (el._config & CONFIG_OPTIMISTIC && !projectionWriteActive) return GlobalQueue._optimisticWrite(el, v);
	const currentValue = el._pendingValue === NOT_PENDING ? el._value : el._pendingValue;
	if (typeof v === "function") v = v(currentValue);
	if (!(!!(el._statusFlags & STATUS_UNINITIALIZED) || !el._equals || !el._equals(currentValue, v))) return v;
	if (attrHooks !== null) attrHooks.write(el, currentValue, v);
	const wasStaged = el._pendingValue !== NOT_PENDING;
	if (!wasStaged) queuePendingNode(el);
	el._pendingValue = v;
	el._config & CONFIG_HAS_COMPANIONS && GlobalQueue._syncCompanions !== null && GlobalQueue._syncCompanions(el, v);
	if (el._fn !== void 0) el._time = clock;
	if (wasStaged && el._notifiedAt === notifyEpoch && currentOptimisticLane === null && !reaskArmed) return v;
	insertSubs(el);
	schedule();
	return v;
}
/**
* Suppresses automatic recomputation of `el` until the scheduler drains. Used
* when a manual write should win over dependency changes queued in the same
* tick. The MANUAL_WRITE flag is cleared by the pending-node drain; projection
* computeds don't commit values, but they still need the same end-of-tick
* cleanup point.
*/
function suppressComputedRecompute(el) {
	deleteFromHeap(el, queueFor(el));
	if (!(el._flags & REACTIVE_MANUAL_WRITE) && el._pendingValue === NOT_PENDING) {
		queuePendingNode(el);
		schedule();
	}
	el._flags = el._flags & -4 | REACTIVE_MANUAL_WRITE;
	el._manualWriteTime = clock;
}
/**
* User-facing setter for the memo form of `createSignal(fn)`. Behaves like
* `setSignal`, but also cancels any pending recompute of the memo so the
* manual value wins over a value that would otherwise be produced by an
* upstream change in the same tick.
*/
function setMemo(el, v) {
	const result = setSignal(el, v);
	suppressComputedRecompute(el);
	return result;
}
/**
* Executes `fn` with the given `owner` set as the current owner. Any reactive
* primitives (`createSignal`, `createMemo`, `createEffect`, `onCleanup`,
* `cleanup`, etc.) created inside `fn` are attached to that owner, so they
* are disposed when the owner is disposed.
*
* The classic pattern: capture the current owner with `getOwner()` inside a
* component, then re-enter it from a callback (event handler, async resolve,
* setTimeout) so disposables created in the callback get cleaned up with the
* component.
*
* @example
* ```ts
* function delayed<T>(ms: number, fn: () => T) {
*   const owner = getOwner();
*   setTimeout(() => runWithOwner(owner, fn), ms);
* }
* ```
*/
function runWithOwner(owner, fn) {
	if (owner && owner._flags & REACTIVE_DISPOSED) {
		const message = "[RUN_WITH_DISPOSED_OWNER] runWithOwner called with a disposed owner. Children created inside will never be disposed.";
		emitDiagnostic({
			code: "RUN_WITH_DISPOSED_OWNER",
			kind: "owner",
			severity: "warn",
			message,
			ownerId: owner.id,
			ownerName: owner._name
		});
		console.warn(message);
	}
	const oldContext = context;
	const prevTracking = tracking;
	context = owner;
	tracking = false;
	try {
		return fn();
	} finally {
		context = oldContext;
		tracking = prevTracking;
	}
}
function staleValues(fn, set = true) {
	const prevStale = stale;
	stale = set;
	try {
		return fn();
	} finally {
		stale = prevStale;
	}
}
/**
* Invalidates one reactive source, forcing it to re-execute even if its inputs
* haven't changed.
*
* Pass either a Solid-created accessor or a projected store created from
* `createStore(fn, ...)` / `createProjection(...)`. `refresh()` is a
* write-like invalidation operation: it does not read the target's value, and
* refreshing a plain signal accessor is a no-op.
*
* Use it to invalidate cached async values (e.g. force a re-fetch) without
* tearing the consumer down.
*
* @example
* ```ts
* const user = createMemo(async () => fetch(`/users/${id()}`).then(r => r.json()));
*
* // Re-fetch on demand
* <button onClick={() => refresh(user)}>Reload</button>
* ```
*/
function refresh(target) {
	const node = target?.[$REFRESH];
	if (!node) {
		const message = "[INVALID_REFRESH_TARGET] refresh() expects a Solid source accessor or refreshable store. Pass the original source target, not a wrapper function or derived property read.";
		emitDiagnostic({
			code: "INVALID_REFRESH_TARGET",
			kind: "write",
			severity: "error",
			message
		});
		throw new Error(message);
	}
	if (context && !((node._config ?? 0) & CONFIG_OWNED_WRITE) && !(context._config & CONFIG_CHILDREN_FORBIDDEN)) {
		emitDiagnostic({
			code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
			kind: "write",
			severity: "error",
			message: REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE,
			ownerId: context.id,
			ownerName: context._name,
			nodeName: node._name,
			data: { operation: "refresh" }
		});
		throw new Error(REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE);
	}
	if (typeof node._fn === "function" && !(node._flags & REACTIVE_DISPOSED)) {
		if (node._flags & REACTIVE_MANUAL_WRITE) {
			if (node._manualWriteTime === clock) return;
			node._flags &= -1025;
		} else if (!(node._flags & 11)) {
			node._flags |= REACTIVE_REASK;
			armReaskClear();
		}
		node._flags = node._flags & -2 | REACTIVE_DIRTY;
		if (attrHooks !== null) attrHooks.refreshed(node);
		insertIntoHeap(node, queueFor(node));
		schedule();
	}
}
var externalSourceConfig = null;
/**
* Registers a factory that bridges external reactive systems (e.g. MobX, Vue refs)
* into Solid's tracking graph. Every computation will be wrapped so that the
* external library can track its own dependencies alongside Solid's.
*
* Multiple calls pipe together: each new factory wraps the previous one.
*
* @param config.factory receives `(fn, trigger)` — wrap fn execution in external tracking,
*   call trigger when external deps change. Return `{ track, dispose }`.
* @param config.untrack optional wrapper for `untrack` — disables external tracking too.
*
* @example
* ```ts
* // Bridge an external "subscribe / notify" library into Solid's graph.
* // `factory` wraps every Solid compute so the external library can attach
* // its own dependency tracker; `trigger` re-runs the compute on external
* // change. `untrack` mirrors Solid's `untrack()` into the external library
* // so that reads inside `untrack(...)` don't get tracked twice.
* enableExternalSource({
*   factory: (compute, trigger) => {
*     const sub = externalLib.subscribe(trigger);
*     return {
*       track: prev => externalLib.run(() => compute(prev)),
*       dispose: () => sub.unsubscribe()
*     };
*   },
*   untrack: fn => externalLib.untracked(fn)
* });
* ```
*/
function wireExternalSource(self) {
	const bridgeSignal = signal(void 0, {
		equals: false,
		ownedWrite: true
	});
	const source = externalSourceConfig.factory(self._fn, () => {
		setSignal(bridgeSignal, void 0);
	});
	cleanup(() => source.dispose());
	self._fn = (prev) => {
		read(bridgeSignal);
		return source.track(prev);
	};
}
function externalUntrack(fn) {
	return externalSourceConfig.untrack(fn);
}
function syncExternalHooks() {
	GlobalQueue._wireExternalSource = externalSourceConfig ? wireExternalSource : null;
	GlobalQueue._externalUntrack = externalSourceConfig ? externalUntrack : null;
}
function enableExternalSource(config) {
	const { factory, untrack: untrackFn = (fn) => fn() } = config;
	if (externalSourceConfig) {
		const { factory: oldFactory, untrack: oldUntrack } = externalSourceConfig;
		externalSourceConfig = {
			factory: (fn, trigger) => {
				const oldSource = oldFactory(fn, trigger);
				const source = factory((x) => oldSource.track(x), trigger);
				return {
					track: (x) => source.track(x),
					dispose() {
						source.dispose();
						oldSource.dispose();
					}
				};
			},
			untrack: (fn) => oldUntrack(() => untrackFn(fn))
		};
	} else externalSourceConfig = {
		factory,
		untrack: untrackFn
	};
	syncExternalHooks();
}
/**
* Context provides a form of dependency injection. It is used to save from needing to pass
* data as props through intermediate components. This function creates a new context object
* that can be used with `getContext` and `setContext`.
*
* A default value can be provided here which will be used when a specific value is not provided
* via a `setContext` call.
*/
function createContext$1(defaultValue, description) {
	return {
		id: Symbol(description),
		defaultValue
	};
}
/**
* Low-level owner-targeted context read. The user-facing read API is
* `useContext` (in `solid-js`), which wraps this primitive. Exposed here for
* cross-package wiring (e.g. hydration-aware context plumbing).
*
* @throws `NoOwnerError` if there's no owner at the time of call.
* @throws `ContextNotFoundError` if a context value has not been set yet.
*
* @internal
*/
function getContext(context, owner = getOwner()) {
	if (!owner) throw new NoOwnerError();
	const value = hasContext(context, owner) ? owner._context[context.id] : context.defaultValue;
	if (isUndefined(value)) throw new ContextNotFoundError();
	return value;
}
/**
* Low-level owner-targeted context write. The user-facing API is
* `createContext` (in `solid-js`); its provider component wraps this
* primitive. Exposed here for cross-package wiring.
*
* @throws `NoOwnerError` if there's no owner at the time of call.
*
* @internal
*/
function setContext(context, value, owner = getOwner()) {
	if (!owner) throw new NoOwnerError();
	owner._context = {
		...owner._context,
		[context.id]: isUndefined(value) ? context.defaultValue : value
	};
}
function hasContext(context, owner) {
	return !isUndefined(owner?._context[context.id]);
}
function isUndefined(value) {
	return typeof value === "undefined";
}
/**
* The optimistic write engine, moved out of core.ts/scheduler.ts. Everything
* here serves only optimistic overrides — createOptimistic,
* createOptimisticStore (and its store-node writes), and the verdict layer's
* companions (which are optimistic nodes). Modules that can create optimistic
* state call `installOptimisticEngine()` before creating it; apps that never
* import one of those APIs never retain any of this.
*
* Core call sites fire the hooks behind guards on state only this module can
* create (`_overrideValue !== undefined`, `currentOptimisticLane !== null`,
* `_optimisticNodes.length`, `activeLanes.size`), so `!` invocations are safe
* once the gate holds — the same late-binding contract as verdict.ts.
*/
/** The optimistic half of setSignal, fired when `_overrideValue !== undefined`. */
function optimisticWrite(el, v) {
	const hasOverride = el._x?._overrideValue !== NOT_PENDING;
	const currentValue = hasOverride ? unwrapOverride(el._x?._overrideValue) : el._value;
	if (typeof v === "function") v = v(currentValue);
	if (!(!!(el._statusFlags & STATUS_UNINITIALIZED) || !!((el._flags ?? 0) & 3) || !el._equals || !el._equals(currentValue, v))) {
		if (hasOverride) {
			const transition = resolveTransition(el);
			if (transition && activeTransition !== transition) globalQueue.initTransition(transition);
		}
		return v;
	}
	if (hasOverride) globalQueue.initTransition(resolveTransition(el));
	else globalQueue._batch._optimisticNodes.push(el);
	ext(el)._overrideOwner = activeTransition;
	const lane = getOrCreateLane(el);
	ext(el)._optimisticLane = lane;
	el._config |= CONFIG_HAS_LANE;
	ext(el)._overrideValue = v === void 0 ? OVERRIDE_UNDEFINED : v;
	(el._x?._pendingSignal !== void 0 || el._x?._latestValueComputed !== void 0) && GlobalQueue._syncCompanions !== null && GlobalQueue._syncCompanions(el, v);
	if (el._fn !== void 0) el._time = clock;
	insertSubs(el, true);
	schedule();
	return v;
}
/**
* transitionComplete's override blockage: a settling transition stays open
* while one of its optimistic nodes holds an active override that is still
* pending on real (non-affects-sentinel) async.
*/
function transitionBlocked(transition) {
	for (let i = 0; i < transition._optimisticNodes.length; i++) {
		const node = transition._optimisticNodes[i];
		if (hasActiveOverride$1(node) && "_statusFlags" in node && node._statusFlags & STATUS_PENDING && node._x?._error instanceof NotReadyError) return true;
	}
	return false;
}
function resolveOptimisticNodes(nodes) {
	const len = nodes.length;
	for (let i = 0; i < len; i++) {
		const node = nodes[i];
		if (node._x !== null) node._x._optimisticLane = void 0;
		if (!(node._statusFlags & STATUS_PENDING)) node._statusFlags &= -5;
		const prevOverride = node._x?._overrideValue;
		ext(node)._overrideValue = NOT_PENDING;
		if (prevOverride !== NOT_PENDING && node._value !== unwrapOverride(prevOverride)) insertSubs(node, true);
		node._transition = null;
		if (node._x !== null) node._x._overrideOwner = null;
	}
	for (let i = 0; i < len; i++) {
		const node = nodes[i];
		if (node._x?._pendingSignal || node._x?._latestValueComputed) GlobalQueue._snapCompanions(node);
		const owner = node._x?._parentSource;
		if (owner && (owner._x?._pendingSignal === node || owner._x?._latestValueComputed === node)) GlobalQueue._snapCompanions(owner);
	}
	nodes.splice(0, len);
}
function runQueue(queue, type) {
	for (let i = 0; i < queue.length; i++) queue[i](type);
}
/**
* Run effects from all lanes that are ready (no pending async).
*/
function runLaneEffects(type) {
	for (const lane of activeLanes) {
		if (lane._mergedInto || lane._pendingAsync.size > 0) continue;
		const effects = lane._effectQueues[type - 1];
		if (effects.length) {
			lane._effectQueues[type - 1] = [];
			runQueue(effects, type);
		}
	}
}
function cleanupCompletedLanes(completingTransition) {
	for (const lane of activeLanes) {
		if (!(completingTransition ? lane._transition === completingTransition : !lane._transition)) continue;
		if (!lane._mergedInto) {
			if (lane._effectQueues[0].length) runQueue(lane._effectQueues[0], EFFECT_RENDER);
			if (lane._effectQueues[1].length) runQueue(lane._effectQueues[1], EFFECT_USER);
		}
		if (lane._source._x?._optimisticLane === lane) {
			if (lane._source._x !== null) lane._source._x._optimisticLane = void 0;
		}
		lane._pendingAsync.clear();
		lane._effectQueues[0].length = 0;
		lane._effectQueues[1].length = 0;
		activeLanes.delete(lane);
		signalLanes.delete(lane._source);
	}
}
/** read()'s per-lane suspension test (pending-throw path, lane context). */
function laneSuspends(owner) {
	const pendingLane = owner._x?._optimisticLane;
	if (!pendingLane) return false;
	return findLane(pendingLane) === findLane(currentOptimisticLane) && !hasActiveOverride$1(owner);
}
/**
* read()'s entanglement gate: a reader recomputing under an optimistic lane
* that reads a pending mid-transition write sees the committed value; the sub
* is recorded for replay at commit.
*/
function gatedRead(el, owner, c) {
	if (latestReadActive || el._pendingValue === NOT_PENDING || el._fn || owner !== el && !(owner._flags & REACTIVE_MANUAL_WRITE)) return false;
	activeTransition._gatedSubs.add(c);
	return true;
}
/**
* read()'s value selection under a lane: return the committed `_value` for
* optimistic/lane-assigned signals, stale-mode reads, and pending owners.
*/
function laneReadsCommitted(el, owner, c) {
	if (el._x?._overrideValue !== void 0 || !!el._x?._optimisticLane || !!(owner._statusFlags & STATUS_PENDING)) {
		if (el._pendingValue !== NOT_PENDING) (activeTransition ?? globalQueue._batch)._gatedSubs.add(c);
		return true;
	}
	if (owner === el && stale && c._x?._parentSource !== el) {
		if (el._pendingValue !== NOT_PENDING) (activeTransition ?? globalQueue._batch)._gatedSubs.add(c);
		return true;
	}
	return false;
}
/**
* recompute()'s lane posture: resolve the node's own lane (own=true), or adopt
* a dependency's optimistic lane (own=false — parent-deeper-than-owned-child
* can run before its OPT-dirty child propagates).
*/
function recomputeLane(el, own) {
	if (own) {
		const lane = resolveLane(el);
		if (!lane) return null;
		if (!globalQueue._running && !activeTransition && !lane._transition && lane._source._x?._parentSource !== void 0 && el._x?._overrideValue === void 0) {
			if (el._x !== null) el._x._optimisticLane = void 0;
			return false;
		}
		return lane;
	}
	for (let d = el._deps; d; d = d._nextDep) {
		const dep = d._dep;
		if (dep._flags & REACTIVE_OPTIMISTIC_DIRTY) {
			const depLane = resolveLane(dep);
			if (depLane) {
				el._flags |= REACTIVE_OPTIMISTIC_DIRTY;
				assignOrMergeLane(el, depLane);
				return depLane;
			}
		}
	}
	return null;
}
/** recompute()'s catch path: track pending async in the current lane. */
function laneAsyncPending(el) {
	const lane = findLane(currentOptimisticLane);
	if (lane._source !== el) {
		lane._pendingAsync.add(el);
		ext(el)._optimisticLane = lane;
		el._config |= CONFIG_HAS_LANE;
		GlobalQueue._updatePendingSignal !== null && GlobalQueue._updatePendingSignal(lane._source);
	}
}
/** recompute()'s success path: the node's async settled, clear it from its lane. */
function laneAsyncSettled(el) {
	const resolvedLane = resolveLane(el);
	if (resolvedLane) {
		resolvedLane._pendingAsync.delete(el);
		GlobalQueue._updatePendingSignal !== null && GlobalQueue._updatePendingSignal(resolvedLane._source);
	}
}
function trackOptimisticStore(store) {
	globalQueue._batch._optimisticStores.add(store);
	schedule();
}
/**
* Installs the engine's hooks. Idempotent; called by every module that can
* create optimistic state (verdict.ts at module top level, createOptimistic
* and createOptimisticStore at first call) BEFORE any optimistic node exists.
*/
function installOptimisticEngine() {
	if (GlobalQueue._optimisticWrite !== null) return;
	GlobalQueue._optimisticWrite = optimisticWrite;
	GlobalQueue._resolveOptimistic = resolveOptimisticNodes;
	GlobalQueue._transitionBlocked = transitionBlocked;
	GlobalQueue._cleanupLanes = cleanupCompletedLanes;
	GlobalQueue._runLaneEffects = runLaneEffects;
	GlobalQueue._gatedRead = gatedRead;
	GlobalQueue._laneSuspends = laneSuspends;
	GlobalQueue._laneReadsCommitted = laneReadsCommitted;
	GlobalQueue._recomputeLane = recomputeLane;
	GlobalQueue._laneAsyncPending = laneAsyncPending;
	GlobalQueue._laneAsyncSettled = laneAsyncSettled;
	GlobalQueue._trackOptimisticStore = trackOptimisticStore;
}
/**
* The isPending()/latest() verdict layer, moved out of core.ts. Importing this
* module installs the companion-maintenance hooks on GlobalQueue; apps that
* never import isPending/latest never pay for any of it.
*/
installOptimisticEngine();
var pendingProbe = null;
/**
* Probes whose verdict was suppressed by the fresh-read pairing rule while
* the held write's fate was still undecided (see recordFreshRead /
* wakeSuppressedProbes): held node → the wrapper computeds that probed it.
* Entries die with the hold — the commit/revert snap clears them.
*/
var suppressedProbes = /* @__PURE__ */ new Map();
/**
* Get or create the pending signal for a node (lazy).
* Used by isPending() to track pending state reactively.
*/
/** #3038: register a companion-carrying firewall child on its firewall's
* companion set and arm the post-recompute snap (CONFIG_CHILD_COMPANIONS is
* the one-load gate at the call sites). The snap then iterates exactly the
* children someone asked verdicts of — O(companions) — never the full
* `_child` chain, which carries one node per materialized leaf (the
* O(all-leaves-ever-read)-per-update pathology). Entries are permanent like
* the companions themselves; a store with no leaf-level isPending()/latest()
* reads never allocates the set or pays the walk. */
function markFirewallChildCompanions(el) {
	const fw = el._firewall;
	if (!fw) return;
	fw._config |= CONFIG_CHILD_COMPANIONS;
	(ext(fw)._companionChildren ??= /* @__PURE__ */ new Set()).add(el);
}
function getPendingSignal(el) {
	let ps = el._x?._pendingSignal;
	if (!ps) {
		ps = optimisticSignal(false, { ownedWrite: true });
		ext(el)._pendingSignal = ps;
		el._config |= CONFIG_HAS_COMPANIONS;
		markFirewallChildCompanions(el);
		ext(ps)._parentSource = el;
		if (computePendingState(el)) setSignal(ps, true);
	}
	return ps;
}
function collectPendingSources(el) {
	if (!pendingProbe) return;
	pendingProbe.sources.add(el);
	const owner = el._firewall || el;
	if (owner !== el) pendingProbe.sources.add(owner);
}
/**
* Adds a node to the active isPending() probe without reading it. The store's
* untracked-probe fallback (`witnessAffectsMark`) reaches this through
* `GlobalQueue._witnessAffects` — its callers guard on `pendingCheckActive`,
* which only flips inside `isPending()`, so the hook is always installed by
* the time it can fire.
*/
function witnessAffects(node) {
	pendingProbe?.sources.add(node);
}
/**
* The affects() coverage walk — the read half of the dedicated mark channel.
* A node is covered by a live mark iff it carries one (`_affectsCount`) or
* derives, through its CURRENT deps (hopping store firewalls), from a node
* that does. Pull-based coverage means graph rewires, mid-window recomputes,
* and probe-triggered recomputes can never strand or strip a mark — there is
* nothing stored downstream to corrupt. Probe-created links
* (`_pendingObserver`) are skipped so an `isPending` wrapper memo never
* inherits the coverage it reports on.
*/
function markWalk(el, seen) {
	if (el._x?._affectsCount) return true;
	if (el._statusFlags & STATUS_ERROR) return false;
	if (seen.has(el)) return false;
	seen.add(el);
	const firewall = el._firewall;
	if (firewall && markWalk(firewall, seen)) return true;
	const comp = el;
	const tail = comp._flags & REACTIVE_RECOMPUTING_DEPS ? comp._depsTail : void 0;
	if (tail !== null) for (let d = comp._deps ?? null; d !== null; d = d._nextDep) {
		if (!d._pendingObserver && markWalk(d._dep, seen)) return true;
		if (d === tail) break;
	}
	return false;
}
/** Gated entry: apps with no live mark pay one integer compare. */
function markCovered(el) {
	return activeAffectsMarks !== 0 && markWalk(el, /* @__PURE__ */ new Set());
}
function quietPending(el) {
	if (el._x?._pendingSources) {
		for (const source of el._x._pendingSources) if (!source._x?._reask) return false;
		return true;
	}
	return el._x?._reask ?? false;
}
function newQuestionInFlight(comp) {
	return !!(comp._statusFlags & STATUS_PENDING) && !(comp._statusFlags & STATUS_UNINITIALIZED) && !quietPending(comp);
}
function computePendingState(el) {
	const comp = el;
	if (comp._flags & REACTIVE_DISPOSED) return false;
	if (markCovered(el)) return true;
	const firewall = el._firewall;
	if (el._x?._parentSource) {
		const parentNode = el._x?._parentSource;
		return newQuestionInFlight(parentNode._firewall || parentNode);
	}
	if (firewall && el._pendingValue !== NOT_PENDING && !hasActiveOverride$1(el)) return !!(firewall._flags & REACTIVE_MANUAL_WRITE) || !firewall._x?._inFlight && !(firewall._statusFlags & STATUS_PENDING) || !!(firewall._statusFlags & STATUS_PENDING) && quietPending(firewall);
	if (el._pendingValue !== NOT_PENDING && !(comp._statusFlags & STATUS_UNINITIALIZED) && !comp._loading) {
		if (hasActiveOverride$1(el)) return !el._equals || !el._equals(el._pendingValue, unwrapOverride(el._x?._overrideValue));
		return true;
	}
	return newQuestionInFlight(comp);
}
function syncCompanions(el, value) {
	if (el._x?._pendingSignal) updatePendingSignal(el);
	if (el._x?._latestValueComputed) setSignal(el._x?._latestValueComputed, value);
}
function updatePendingSignal(el) {
	if (el._x?._pendingSignal) setSignal(el._x?._pendingSignal, computePendingState(el));
	if (el._x?._latestValueComputed) updatePendingSignal(el._x?._latestValueComputed);
}
function updateChildCompanions(el) {
	const companions = el._x?._companionChildren;
	if (companions === void 0) return;
	for (const child of companions) updatePendingSignal(child);
}
/**
* Re-derive every verdict companion downstream of `el` (subs + firewall
* children, dedup'd). The affects() channel's poke walk: registration and
* re-ask flips use the live write path (companion setSignal — its own lane
* lets the wake escape an incomplete transition's effect stash, #2887);
* mark release passes `snap` because it runs inside queue finalization,
* where companion writes must land committed (a setSignal there would open
* a fresh override window that nothing settles).
*/
function repollDownstreamVerdicts(el, snap = false) {
	const update = snap ? snapCompanionsToState : updatePendingSignal;
	const visited = /* @__PURE__ */ new Set();
	const visit = (node) => {
		if (visited.has(node)) return;
		visited.add(node);
		if (node._x?._pendingSignal || node._x?._latestValueComputed) update(node);
		for (let s = node._subs; s !== null; s = s._nextSub) visit(s._sub);
		for (let child = node._x?._child ?? null; child !== null; child = child._nextChild) visit(child);
	};
	visit(el);
}
/**
* The correction half of the provisional fresh-read suppression (see
* collectPending): fired from the sanctioned async-registration site
* (GlobalQueue.notify) when a transaction gains an in-flight async blocker.
* Every probe that returned "not pending" purely because it read a held
* value belonging to that transaction re-runs — its re-probe now sees the
* live blocker through heldAwaitingAsync and lands the true verdict. The
* wake mirrors a companion write's own notification (optimistic-dirty on the
* companion's lane) so the corrected verdict commits and flushes immediately
* instead of being held with the transaction it reports on.
*/
function wakeSuppressedProbes(transition) {
	if (suppressedProbes.size === 0) return;
	let woke = false;
	for (const [node, probes] of suppressedProbes) {
		const nt = node._transition;
		const t = nt ? currentTransition(nt) : null;
		if (!t) {
			suppressedProbes.delete(node);
			continue;
		}
		if (t !== transition) continue;
		suppressedProbes.delete(node);
		const lane = node._x?._pendingSignal?._x?._optimisticLane;
		for (const p of probes) {
			if (p._flags & REACTIVE_DISPOSED) continue;
			p._flags |= REACTIVE_OPTIMISTIC_DIRTY;
			if (lane) assignOrMergeLane(p, lane);
			else if (p._x !== null) p._x._optimisticLane = void 0;
			enqueueSub(p);
			woke = true;
		}
	}
	if (woke) schedule();
}
function snapCompanionsToState(owner) {
	suppressedProbes.size !== 0 && suppressedProbes.delete(owner);
	const sig = owner._x?._pendingSignal;
	if (sig && (sig._x?._overrideValue === void 0 || sig._x?._overrideValue === NOT_PENDING)) {
		const pending = computePendingState(owner);
		if (sig._value !== pending || sig._pendingValue !== NOT_PENDING) {
			sig._value = pending;
			sig._pendingValue = NOT_PENDING;
			insertSubs(sig);
			schedule();
		}
	}
	const shadow = owner._x?._latestValueComputed;
	if (shadow && !(shadow._flags & REACTIVE_DISPOSED)) {
		if ((shadow._x?._overrideValue === void 0 || shadow._x?._overrideValue === NOT_PENDING) && shadow._pendingValue === NOT_PENDING && !Object.is(shadow._value, owner._value) && !(shadow._flags & 3)) {
			shadow._flags |= REACTIVE_DIRTY;
			insertIntoHeap(shadow, queueFor(shadow));
			insertSubs(shadow);
			schedule();
		}
		snapCompanionsToState(shadow);
	}
}
function getLatestValueComputed(el) {
	let lvc = el._x?._latestValueComputed;
	if (lvc && lvc._flags & REACTIVE_DISPOSED) lvc = void 0;
	if (!lvc) {
		const prevPending = latestReadActive;
		setLatestReadActive(false);
		const prevCheck = pendingCheckActive;
		setPendingCheckActive(false);
		const prevContext = context;
		setContextInternal(null);
		lvc = optimisticComputed(() => read(el));
		ext(el)._latestValueComputed = lvc;
		el._config |= CONFIG_HAS_COMPANIONS;
		markFirewallChildCompanions(el);
		ext(lvc)._parentSource = el;
		if (el._pendingValue !== NOT_PENDING && !hasActiveOverride$1(el)) setSignal(lvc, el._pendingValue);
		setContextInternal(prevContext);
		setPendingCheckActive(prevCheck);
		setLatestReadActive(prevPending);
	}
	return lvc;
}
/** The latest()-mode read path, installed as GlobalQueue._latestRead. */
function latestRead(el) {
	const pendingComputed = getLatestValueComputed(el);
	const prevPending = latestReadActive;
	setLatestReadActive(false);
	const visibleValue = el._x?._overrideValue !== void 0 && el._x?._overrideValue !== NOT_PENDING ? unwrapOverride(el._x?._overrideValue) : el._value;
	let value;
	try {
		const queue = queueFor(pendingComputed);
		if (pendingComputed._height >= queue._min && !(pendingComputed._flags & 96)) {
			markHeap(queue);
			prepareComputed(pendingComputed, true);
		}
		value = read(pendingComputed);
	} catch (e) {
		if (e instanceof NotReadyError && (!context || !(el._statusFlags & STATUS_UNINITIALIZED))) return visibleValue;
		throw e;
	} finally {
		setLatestReadActive(prevPending);
	}
	if (pendingComputed._statusFlags & STATUS_PENDING) return visibleValue;
	if (stale && currentOptimisticLane && pendingComputed._x?._optimisticLane) {
		const pcLane = findLane(pendingComputed._x?._optimisticLane);
		if (pcLane !== findLane(currentOptimisticLane) && pcLane._pendingAsync.size > 0) return visibleValue;
	}
	if (pendingComputed._pendingValue !== NOT_PENDING && !hasActiveOverride$1(pendingComputed) && !(stale && pendingComputed._transition && activeTransition !== pendingComputed._transition)) return pendingComputed._pendingValue;
	return value;
}
/** The isPending()-probe read path, installed as GlobalQueue._pendingCheck. */
function pendingCheckRead(el, c, owner, firewall) {
	setPendingCheckActive(false);
	if (typeof el._fn === "function") prepareComputed(el, true);
	const ownerStatus = owner._statusFlags;
	if (c && ownerStatus & STATUS_PENDING && ownerStatus & STATUS_UNINITIALIZED) {
		if (tracking && el !== c) link(el, c);
		setPendingCheckActive(true);
		throw owner._x?._error;
	}
	collectPendingSources(el);
	if (firewall) collectPendingSources(firewall);
	setPendingCheckActive(true);
}
/**
* A held node whose transaction still has an async question in flight. The
* probe's fresh-read pairing rule (#2831 — "a reader that sees the fresh
* value must not also be told it is pending") only applies to LANDED answers
* awaiting reveal; while the answer is still computing, the fresh value the
* reader saw is an input, and pending remains the truth for every reader
* (#3028).
*/
function heldAwaitingAsync(el) {
	const et = el._transition;
	const t = et ? currentTransition(et) : null;
	if (!t || t._done) return false;
	for (const [source, reporters] of t._asyncReporters) if (reporters.size && source._statusFlags & STATUS_PENDING && source._x?._error?.source === source) return true;
	return false;
}
function recordFreshRead(el, value) {
	if (pendingProbe !== null && el._pendingValue !== NOT_PENDING && value === el._pendingValue) {
		if (heldAwaitingAsync(el)) return;
		pendingProbe.freshReads.add(el);
	}
}
function applyReask(el, hadReask) {
	const wasPending = !!(el._statusFlags & STATUS_PENDING);
	const isReask = hadReask && !(wasPending && !el._x?._reask);
	const changed = wasPending && (el._x?._reask ?? false) !== isReask;
	if (isReask) ext(el)._reask = true;
	else if (el._x !== null) el._x._reask = false;
	return changed;
}
function latest(fn) {
	const prevLatest = latestReadActive;
	setLatestReadActive(true);
	try {
		return fn();
	} finally {
		setLatestReadActive(prevLatest);
	}
}
function isPending(fn) {
	const prevPendingCheck = pendingCheckActive;
	const prevProbe = pendingProbe;
	setPendingCheckActive(true);
	const probe = pendingProbe = {
		found: false,
		sources: /* @__PURE__ */ new Set(),
		freshReads: /* @__PURE__ */ new Set(),
		suppressed: []
	};
	const collectPending = () => {
		setPendingCheckActive(false);
		const prevStrictRead = strictRead;
		setStrictRead(false);
		try {
			probe.sources.forEach((source) => {
				if (read(getPendingSignal(source))) if (!probe.freshReads.has(source)) probe.found = true;
				else probe.suppressed.push(source);
			});
		} finally {
			setStrictRead(prevStrictRead);
			setPendingCheckActive(true);
		}
		if (!probe.found && probe.suppressed.length && context && typeof context._fn === "function") for (const source of probe.suppressed) {
			let probes = suppressedProbes.get(source);
			if (!probes) suppressedProbes.set(source, probes = /* @__PURE__ */ new Set());
			probes.add(context);
		}
	};
	try {
		fn();
		collectPending();
		return probe.found;
	} catch (e) {
		collectPending();
		if (e instanceof NotReadyError) {
			const uninitialized = !!(e.source?._statusFlags & STATUS_UNINITIALIZED);
			if (probe.found && !uninitialized) return true;
			if (context && uninitialized) throw e;
		}
		return probe.found;
	} finally {
		setPendingCheckActive(prevPendingCheck);
		pendingProbe = prevProbe;
	}
}
GlobalQueue._syncCompanions = syncCompanions;
GlobalQueue._updatePendingSignal = updatePendingSignal;
GlobalQueue._updateChildCompanions = updateChildCompanions;
GlobalQueue._snapCompanions = snapCompanionsToState;
GlobalQueue._latestRead = latestRead;
GlobalQueue._pendingCheck = pendingCheckRead;
GlobalQueue._recordFresh = recordFreshRead;
GlobalQueue._applyReask = applyReask;
GlobalQueue._repollVerdicts = repollDownstreamVerdicts;
GlobalQueue._witnessAffects = witnessAffects;
GlobalQueue._wakeSuppressedProbes = wakeSuppressedProbes;
/**
* Effects are the leaf nodes of our reactive graph. When their sources change, they are
* automatically added to the queue of effects to re-execute, which will cause them to fetch their
* sources and recompute
*/
function effect(compute, effect, error, options) {
	const node = createEffectNode(compute, effect, error, !!options?.user ? EFFECT_USER : EFFECT_RENDER, notifyEffectStatus, options);
	recompute(node, true);
	!options?.defer && (node._type === EFFECT_USER || options?.schedule ? node._queue.enqueue(node._type, runEffect.bind(null, node)) : runEffect(node));
	if (!node._parent) {
		const message = "[NO_OWNER_EFFECT] Effects created outside a reactive context will never be disposed";
		emitDiagnostic({
			code: "NO_OWNER_EFFECT",
			kind: "lifecycle",
			severity: "warn",
			message,
			ownerId: node.id,
			ownerName: node._name,
			data: { effectType: "effect" }
		});
		console.warn(message);
	}
}
function notifyEffectStatus(status, error) {
	const actualStatus = status !== void 0 ? status : this._statusFlags;
	const actualError = error !== void 0 ? error : this._x?._error;
	if (actualStatus & STATUS_ERROR) {
		this._queue.notify(this, STATUS_PENDING, 0);
		if (this._type === EFFECT_USER) {
			if (this._statusFlags & STATUS_ERROR) {
				this._modified = true;
				this._queue.enqueue(this._type, this._boundRunEffect ??= runEffect.bind(null, this));
			}
			return;
		}
		if (!this._queue.notify(this, STATUS_ERROR, STATUS_ERROR)) {
			haltReactivity(unwrapStatusError(actualError));
			throw actualError;
		}
	} else if (this._type === EFFECT_RENDER) {
		this._queue.notify(this, 3, actualStatus, actualError);
		if (_hitUnhandledAsync) {
			resetUnhandledAsync();
			const message = "[ASYNC_OUTSIDE_LOADING_BOUNDARY] An async value was read outside a Loading boundary. The root mount will be deferred until all pending async settles.";
			emitDiagnostic({
				code: "ASYNC_OUTSIDE_LOADING_BOUNDARY",
				kind: "async",
				severity: "warn",
				message,
				ownerId: this.id,
				ownerName: this._name
			});
			console.warn(message);
		}
	}
}
function runEffect(node) {
	if (!node._modified || node._flags & REACTIVE_DISPOSED) return;
	if (node._statusFlags & STATUS_ERROR && node._type === EFFECT_USER) {
		const err = unwrapStatusError(node._x?._error);
		node._prevValue = node._value;
		node._modified = false;
		try {
			node._errorFn ? node._errorFn(err, () => {
				const prevCleanup = node._cleanup;
				node._cleanup = void 0;
				prevCleanup?.();
			}) : console.error(err);
		} catch (error) {
			if (!node._queue.notify(node, STATUS_ERROR, STATUS_ERROR)) {
				haltReactivity(error);
				throw error;
			}
		}
		return;
	}
	let prevStrictRead = false;
	prevStrictRead = setStrictRead("an effect callback");
	setEffectCallback(true);
	const prevCleanup = node._cleanup;
	node._cleanup = void 0;
	try {
		prevCleanup?.();
		const nextCleanup = node._effectFn(node._value, node._prevValue);
		if (nextCleanup !== void 0 && typeof nextCleanup !== "function") throw new Error(`${node._name || "effect"} callback returned an invalid cleanup value. Return a cleanup function or undefined.`);
		node._cleanup = nextCleanup;
	} catch (error) {
		ext(node)._error = new StatusError(node, error);
		node._statusFlags |= STATUS_ERROR;
		if (!node._queue.notify(node, STATUS_ERROR, STATUS_ERROR)) {
			haltReactivity(error);
			throw error;
		}
	} finally {
		setStrictRead(prevStrictRead);
		setEffectCallback(false);
		node._prevValue = node._value;
		node._modified = false;
	}
}
GlobalQueue._runEffect = runEffect;
/**
* Internal tracked effect - bypasses heap, goes directly to effect queue.
* Runs as a leaf owner: child primitives and onCleanup are forbidden (true throws).
* Uses stale reads.
*/
function trackedEffect(fn, options) {
	const run = () => {
		if (!node._modified || node._flags & REACTIVE_DISPOSED) return;
		setTrackedQueueCallback(true);
		try {
			node._modified = false;
			recompute(node);
		} finally {
			setTrackedQueueCallback(false);
		}
	};
	const node = computed(() => {
		const prevCleanup = node._cleanup;
		node._cleanup = void 0;
		prevCleanup?.();
		const cleanup = staleValues(fn);
		if (cleanup !== void 0 && typeof cleanup !== "function") throw new Error(`${node._name || "trackedEffect"} callback returned an invalid cleanup value. Return a cleanup function or undefined.`);
		node._cleanup = cleanup;
	}, {
		...options,
		lazy: true
	});
	node._cleanup = void 0;
	node._config = node._config & -33 | CONFIG_CHILDREN_FORBIDDEN;
	node._modified = true;
	node._type = EFFECT_TRACKED;
	ext(node)._notifyStatus = (status, error) => {
		if ((status !== void 0 ? status : node._statusFlags) & STATUS_ERROR) {
			node._queue.notify(node, STATUS_PENDING, 0);
			const err = error !== void 0 ? error : node._x?._error;
			if (!node._queue.notify(node, STATUS_ERROR, STATUS_ERROR)) {
				haltReactivity(unwrapStatusError(err));
				throw err;
			}
		}
	};
	node._run = run;
	node._queue.enqueue(EFFECT_USER, run);
	if (!node._parent) {
		const message = "[NO_OWNER_EFFECT] Effects created outside a reactive context will never be disposed";
		emitDiagnostic({
			code: "NO_OWNER_EFFECT",
			kind: "lifecycle",
			severity: "warn",
			message,
			ownerId: node.id,
			ownerName: node._name,
			data: { effectType: "trackedEffect" }
		});
		console.warn(message);
	}
}
var ACTION_CALLED_IN_OWNED_SCOPE_MESSAGE = "[ACTION_CALLED_IN_OWNED_SCOPE] Calling an action inside an owned scope (component, computation) is not allowed. Call it from an event handler or another imperative scope.";
function restoreTransition(transition, fn) {
	globalQueue.initTransition(transition);
	const result = fn();
	flush();
	return result;
}
/**
* The primitive for mutations: imperative async workflows whose *writes span
* an async gap* — optimistic write, server round-trip, reconciling write —
* where intermediate state must not leak and failure must revert cleanly
* (pair with `createOptimistic` / `createOptimisticStore`).
*
* Navigation-shaped updates do not need an action. A plain setter call is
* enough: reads pull the async, and downstream async computeds hold their
* previous values per-node until the new ones are ready (`isPending` /
* `latest` expose the in-flight state). Reach for `action` only when writes
* happen *after* async work, not merely upstream of it.
*
* Framework-level actions (router form actions, server actions) are
* specializations of this primitive: they are actions in exactly this sense —
* the same transactional semantics — with form binding, serialization, and
* submission tracking layered on top. The shared name is deliberate.
*
* Wraps a generator function so each invocation runs as a single transaction
* (a "transition") that batches every signal/store write between yields. The
* surrounding UI sees one atomic update per yielded step; nothing is committed
* until the action either completes or the next `yield` resolves.
*
* `yield` is the transaction-safe suspension point: the action waits for a
* yielded promise and re-enters the transaction before running the code after
* it. A plain `await` does NOT — the runtime has no hook into an async
* generator's internal await continuations, so writes to fresh signals
* between an `await` and the next `yield` escape the transaction and commit
* immediately. `await` is still the ergonomic choice for typed results; just
* put a bare `yield` before any writes that follow it:
*
* ```ts
* const saved = await api.createTodo(text); // typed result
* yield; // re-enter the transaction before writing
* setTodos(t => { ... });
* ```
*
* (For the same reason, don't call `flush()` inside an action body — it
* drains the transaction mid-step.)
*
* Each call returns a `Promise` that resolves with the generator's return
* value, or rejects if it throws. Pair with `createOptimistic` /
* `createOptimisticStore` to apply tentative writes that auto-revert if the
* action fails.
*
* @example
* ```ts
* const [todos, setTodos] = createOptimisticStore<Todo[]>([]);
*
* const addTodo = action(async function* (text: string) {
*   const tempId = crypto.randomUUID();
*   setTodos(t => { t.push({ id: tempId, text, pending: true }); }); // optimistic
*   const saved = await api.createTodo(text); // network round-trip, typed
*   yield; // re-enter the transaction
*   setTodos(t => {
*     const i = t.findIndex(x => x.id === tempId);
*     if (i >= 0) t[i] = saved;
*   });
*   return saved;
* });
*
* await addTodo("buy milk");
* ```
*/
function action(genFn) {
	return (...args) => {
		{
			const owner = getOwner();
			if (owner && !(owner._config & CONFIG_CHILDREN_FORBIDDEN)) {
				emitDiagnostic({
					code: "ACTION_CALLED_IN_OWNED_SCOPE",
					kind: "write",
					severity: "error",
					message: ACTION_CALLED_IN_OWNED_SCOPE_MESSAGE,
					ownerId: owner.id,
					ownerName: owner._name
				});
				throw new Error(ACTION_CALLED_IN_OWNED_SCOPE_MESSAGE);
			}
		}
		return new Promise((resolve, reject) => {
			const it = genFn(...args);
			globalQueue.initTransition();
			let ctx = activeTransition;
			ctx._actions.push(it);
			const done = (v, e, failed = false) => {
				ctx = currentTransition(ctx);
				const i = ctx._actions.indexOf(it);
				if (i >= 0) ctx._actions.splice(i, 1);
				globalQueue.initTransition(ctx);
				schedule();
				failed ? reject(e) : resolve(v);
			};
			const step = (v, err) => {
				let r;
				try {
					r = err ? it.throw(v) : it.next(v);
				} catch (e) {
					return done(void 0, e, true);
				}
				if (isThenable(r)) return void r.then(run, (e) => done(void 0, e, true));
				run(r);
			};
			const run = (r) => {
				if (r.done) return done(r.value);
				let settled = false;
				try {
					if (isThenable(r.value)) return void r.value.then((v) => {
						if (settled) return;
						settled = true;
						restoreTransition(ctx, () => step(v));
					}, (e) => {
						if (settled) return;
						settled = true;
						restoreTransition(ctx, () => step(e, true));
					});
				} catch (e) {
					if (settled) return;
					settled = true;
					restoreTransition(ctx, () => step(e, true));
					return;
				}
				restoreTransition(ctx, () => step(r.value));
			};
			step();
		});
	};
}
/**
* Low-level reactive-cleanup primitive. Registers a callback that runs when
* the surrounding owner is disposed.
*
* **In 2.0 user code this is rare.** The two cases where you might reach for
* it have better-shaped tools:
*
* - **Component lifecycle (mount/unmount, listeners, intervals):** use
*   {@link onSettled} and **return** a cleanup function. Setup and teardown
*   stay paired in one block. This replaces the 1.x `onMount` + `onCleanup`
*   pairing.
* - **Cleanup tied to an effect run:** `onCleanup` does not belong in
*   `createEffect`'s apply phase. If a compute phase genuinely needs per-run
*   teardown, that's usually a sign the work should be a memo/projection
*   instead, or moved to `onSettled` if it's lifecycle-shaped.
*
* Where `onCleanup` is the right tool is **library / custom-primitive
* internals** — coordinating disposal inside a `createRoot` body, or wiring
* cleanup to a captured owner via `runWithOwner` from a custom factory.
* Application code rarely needs to write any of those shapes directly.
*
* Must be called inside an owner. Calling outside an owner is a no-op (with a
* dev-mode warning).
*
* Cannot be used inside `createTrackedEffect` or `onSettled` — return a
* cleanup function from the callback body instead.
*
* @example
* ```ts
* // Library shape: thread a resource's disposal into a *captured* owner
* // from a factory that has no settle-phase setup of its own. `onSettled`
* // would queue a callback we don't need; `onCleanup` is the leaner
* // primitive when the only job is "register disposal on this owner".
* function bindToOwner<T extends { dispose(): void }>(owner: Owner, resource: T): T {
*   runWithOwner(owner, () => onCleanup(() => resource.dispose()));
*   return resource;
* }
* ```
*/
function onCleanup(fn) {
	{
		const owner = getOwner();
		if (!owner) {
			const message = "[NO_OWNER_CLEANUP] onCleanup called outside a reactive context will never be run";
			emitDiagnostic({
				code: "NO_OWNER_CLEANUP",
				kind: "lifecycle",
				severity: "warn",
				message
			});
			console.warn(message);
		} else if (owner._config & CONFIG_CHILDREN_FORBIDDEN) {
			const message = "[CLEANUP_IN_FORBIDDEN_SCOPE] Cannot use onCleanup inside createTrackedEffect or onSettled; return a cleanup function instead";
			emitDiagnostic({
				code: "CLEANUP_IN_FORBIDDEN_SCOPE",
				kind: "lifecycle",
				severity: "error",
				message,
				ownerId: owner.id,
				ownerName: owner._name
			});
			throw new Error(message);
		}
	}
	return cleanup(fn);
}
function accessor(node) {
	const fn = read.bind(null, node);
	fn[$REFRESH] = node;
	return fn;
}
function createSignal$1(first, second) {
	if (typeof first === "function") {
		const node = computed(first, second);
		node._config &= -33;
		return [accessor(node), setMemo.bind(null, node)];
	}
	const node = signal(first, second);
	registerGraph(node, getOwner());
	return [accessor(node), setSignal.bind(null, node)];
}
function createMemo$1(compute, options) {
	return accessor(computed(compute, options));
}
function createEffect$1(compute, effectFn, options) {
	if (effectFn === void 0) {
		const message = "[MISSING_EFFECT_FN] createEffect requires both a compute function and an effect function. Use `createEffect(() => signal(), value => doWork(value))`. If you want a derived value, use `createMemo`. If you want a one-shot side effect, just call the function directly.";
		emitDiagnostic({
			code: "MISSING_EFFECT_FN",
			kind: "lifecycle",
			severity: "error",
			message
		});
		throw new Error(message);
	}
	effect(compute, effectFn.effect || effectFn, effectFn.error, {
		user: true,
		...options,
		name: options?.name ?? "effect"
	});
}
/**
* Creates a reactive computation that runs during the render phase as DOM elements
* are created and updated but not necessarily connected.
*
* Same compute / effect split as `createEffect`, but scheduled inside the render
* queue rather than after it. Reach for this only when authoring renderer
* plumbing (custom DOM bindings, JSX-generated `insert()` / `spread()` calls).
* App code should use `createEffect`.
*
* ```typescript
* createRenderEffect<T>(compute, effectFn, options?: EffectOptions);
* ```
* @param compute a function that receives its previous value and returns a new value used to react on a computation
* @param effectFn a function that receives the new value and is used to perform side effects
* @param options `EffectOptions` -- name, defer, schedule, transparent
*
* @example
* ```ts
* // Custom directive: bind an element's textContent to a reactive source.
* function bindText(el: HTMLElement, source: () => string) {
*   createRenderEffect(
*     () => source(),
*     value => { el.textContent = value; }
*   );
* }
* ```
*
* @description https://docs.solidjs.com/reference/secondary-primitives/create-render-effect
*/
function createRenderEffect$1(compute, effectFn, options) {
	effect(compute, effectFn, void 0, {
		...options,
		name: options?.name ?? "effect"
	});
}
/**
* Creates a tracked reactive effect where dependency tracking and side effects happen
* in the same scope.
*
* WARNING: Because tracking and effects happen in the same scope, this primitive
* may run multiple times for a single change or show tearing (reading inconsistent
* state). Use only when dynamic subscription patterns require same-scope tracking.
*
* The callback runs during the flush itself: writes made inside it are queued
* into the same flush's continuation and are never visible to the callback's
* own reads (reads return settled values, as in every effect-phase scope), and
* `flush()` cannot be called from inside it (dev throws; production is a
* no-op) — defer with `queueMicrotask(() => flush())` if needed.
*
* ```typescript
* createTrackedEffect(compute, options?: { name?: string });
* ```
* @param compute a function that contains reactive reads to track and returns an optional cleanup function to run on disposal or before next execution
* @param options -- name
*
* @example
* ```ts
* createTrackedEffect(() => {
*   const target = focusedNode();
*   if (!target) return;
*
*   const handler = () => log(target.value());
*   target.on("change", handler);
*
*   return () => target.off("change", handler);
* });
* ```
*
* @description https://docs.solidjs.com/reference/secondary-primitives/create-tracked-effect
*/
function createTrackedEffect(compute, options) {
	trackedEffect(compute, {
		...options,
		name: options?.name ?? "trackedEffect"
	});
}
/**
* Creates a reactive computation that runs after the render phase with flexible tracking.
*
* ```typescript
* const track = createReaction(effectFn, options?: EffectOptions);
* track(() => { // reactive reads });
* ```
* @param effectFn a function (or `EffectBundle`) that is called when tracked function is invalidated
* @param options `EffectOptions` -- name, defer
*
* @example
* ```ts
* const [count, setCount] = createSignal(0);
*
* const track = createReaction(() => {
*   console.log("count changed once, re-arm to listen again");
*   track(() => count()); // re-arm
* });
*
* track(() => count()); // initial arm
*
* setCount(1); // logs once, reaction re-armed for next change
* ```
*
* @description https://docs.solidjs.com/reference/secondary-primitives/create-reaction
*/
function createReaction(effectFn, options) {
	let cl = void 0;
	cleanup(() => cl?.());
	const owner = getOwner();
	let arm;
	return (tracking) => {
		if (arm) {
			dispose(arm);
			arm = void 0;
		}
		runWithOwner(owner, () => {
			effect(() => (tracking(), arm = getOwner()), (node) => {
				arm = void 0;
				cl?.();
				const cleanup = (effectFn.effect || effectFn)?.();
				if (cleanup !== void 0 && typeof cleanup !== "function") throw new Error("Reaction callback returned an invalid cleanup value. Return a cleanup function or undefined.");
				cl = cleanup;
				dispose(node);
			}, effectFn.error, {
				...options,
				name: options?.name ?? "effect",
				user: true,
				defer: true
			});
		});
	};
}
/** Delivers effect applies on a microtask instead of queueing them (#2930). */
var MicrotaskQueue = class extends Queue {
	enqueue(type, fn) {
		queueMicrotask(() => fn(type));
	}
};
/**
* Awaits a reactive expression and returns its first fully-settled value as a
* `Promise`. Pending async reads (`createMemo` returning a promise, etc.) are
* waited on; once the expression returns synchronously without `NotReadyError`
* the promise resolves with that value. If the expression settles with an
* error instead — including an async source that rejects — the promise
* rejects with it.
*
* Must be called *outside* a tracking scope — it doesn't subscribe, it just
* resolves the current value once.
*
* @example
* ```ts
* const user = createMemo(() => fetch(`/users/${id()}`).then(r => r.json()));
*
* // outside any reactive scope
* const initial = await resolve(() => user());
* ```
*
* @param fn a reactive expression to resolve
*/
function resolve(fn) {
	if (getObserver()) throw new Error("Cannot call resolve inside a reactive scope; it only resolves the current value and does not track updates.");
	return new Promise((res, rej) => {
		createRoot((dispose) => {
			const owner = getOwner();
			const queue = new MicrotaskQueue();
			queue._parent = owner._queue;
			owner._queue = queue;
			effect(fn, (value) => {
				res(value);
				dispose();
			}, (err) => {
				rej(err);
				dispose();
			}, { user: true });
		});
	});
}
function createOptimistic$1(first, second) {
	installOptimisticEngine();
	if (typeof first === "function") {
		const node = optimisticComputed(first, second);
		node._config &= -33;
		return [accessor(node), setSignal.bind(null, node)];
	}
	const node = optimisticSignal(first, second);
	registerGraph(node, getOwner());
	return [accessor(node), setSignal.bind(null, node)];
}
/**
* Schedules `callback` to run **once** after the reactive graph has fully
* settled — i.e. once every pending async read inside the current owner has
* resolved and the queue has flushed. Each call registers a single fire; it
* does not create an ongoing subscription.
*
* The canonical lifecycle primitive in 2.0. Three main usages:
*
* - **Component-level setup-and-teardown** *(the most common shape)*: run
*   setup after the component's first stable render and **return a cleanup
*   function** to dispose it on owner disposal. This is the replacement for
*   the 1.x `onMount` + `onCleanup` pairing — setup and teardown live in one
*   block, and `onCleanup` is no longer the right tool for component
*   bodies. (`onMount` no longer exists in 2.0.)
* - **Post-settle "ready" hook:** run once after a component's first stable
*   render — analytics ping, focus, scroll-into-view, etc. No cleanup needed.
* - **Inside an event handler:** schedule work to run after the action /
*   transition triggered by the event has completed.
*
* Reactive reads inside the callback are *not* tracked — to react to
* subsequent settles, register a new `onSettled` each time.
*
* The callback runs during the settle flush itself, which gives it the same
* write semantics as every other effect-phase scope (the effect half of
* `createEffect`, event handlers):
*
* - **Writes** are queued into the same flush's continuation — dependent memos
*   and effects update before the flush returns — but reads inside the
*   callback keep returning the settled (pre-write) values. A callback never
*   observes its own unsettled write. Functional setters still compose:
*   `set(v => v + 1)` twice increments twice.
* - **`flush()` cannot be called** from inside the callback — the flush is
*   already running (dev throws; production is a no-op). To force a drain
*   after this settle, defer it: `queueMicrotask(() => flush())`.
*
* `onCleanup` is **not** allowed inside the callback — return a cleanup
* function instead. The returned cleanup runs on owner disposal.
*
* A cleanup return is only honored when `onSettled` is called from an **owned**
* scope (e.g. a component body). When it fires out of band from an *unowned*
* scope — an event handler, a tracked effect, or another `onSettled` — there is
* no owner lifecycle to bind a cleanup to; returning one is a dev-mode error
* (and is dropped in production). Use the post-settle/event-handler forms below
* for one-shot work, and keep setup-with-teardown in an owned scope.
*
* @example
* ```tsx
* // Component-level setup + teardown — replaces onMount + onCleanup.
* // Subscribe to an external source on mount, unsubscribe on dispose.
* function useViewportWidth() {
*   const [width, setWidth] = createSignal(window.innerWidth);
*   onSettled(() => {
*     const onResize = () => setWidth(window.innerWidth);
*     window.addEventListener("resize", onResize);
*     return () => window.removeEventListener("resize", onResize);
*   });
*   return width;
* }
* ```
*
* @example
* ```tsx
* // Post-settle "ready" hook — no cleanup needed.
* function Dashboard() {
*   const data = createMemo(async () => fetchData());
*
*   onSettled(() => {
*     analytics.track("dashboard.ready");
*   });
*
*   return <Loading fallback={<Spinner />}><pre>{data()}</pre></Loading>;
* }
* ```
*
* @example
* ```tsx
* // Event-handler — runs after the action settles.
* function SaveButton() {
*   const save = action(function* () {
*     yield api.save();
*   });
*
*   const handleClick = () => {
*     save();
*     onSettled(() => toast("Saved!"));
*   };
*
*   return <button onClick={handleClick}>Save</button>;
* }
* ```
*
* @param callback Function to run; may return a cleanup function that fires
*   on owner disposal
*/
function onSettled(callback) {
	const owner = getOwner();
	owner && !(owner._config & CONFIG_CHILDREN_FORBIDDEN) ? createTrackedEffect(() => untrack(callback), { name: "onSettled" }) : globalQueue.enqueue(EFFECT_USER, () => {
		if (callback() !== void 0) {
			const message = "[SETTLED_CLEANUP_UNOWNED] onSettled returned a cleanup in an unowned scope; a cleanup can only be honored under an owner. Call your setup helper from an owned scope (e.g. the component body) instead of from inside an event handler, tracked effect, or another onSettled.";
			emitDiagnostic({
				code: "SETTLED_CLEANUP_UNOWNED",
				kind: "lifecycle",
				severity: "error",
				message
			});
			throw new Error(message);
		}
	});
}
/**
* Ownership (first cut, decision 2026-08-16d): one WeakSet of store-owned
* backings serving both the production identity-skip guard and the false
* no-mutation oracle.
*/
var ownedRaw = /* @__PURE__ */ new WeakSet();
/** raw → target. The only raw-keyed lookup; boundary mechanism (O8). */
var storeNextLookup = /* @__PURE__ */ new WeakMap();
var optHooks = null;
function setOptHooks(h) {
	optHooks = h;
}
/**
* Brand symbols used internally by the store proxy / projection plumbing.
* Cross-package wiring; not part of the user-facing API.
*
* @internal
*/
var $TRACK = Symbol("STORE_TRACK");
var $TARGET = Symbol("STORE_TARGET");
var $PROXY = Symbol("STORE_PROXY");
var $AFFECTS = Symbol("STORE_AFFECTS");
var STORE_VALUE = "v";
var STORE_NODE = "n";
var STORE_HAS = "h";
function lookupTarget(value, lookup) {
	if (lookup !== void 0) {
		const p = lookup.get(value);
		if (p !== void 0) return p[$TARGET] ?? p;
	}
	return storeNextLookup.get(value);
}
var rawValues = /* @__PURE__ */ new WeakSet();
/**
* Marks a value as raw: no store will ever wrap it — every store presents it
* as-is, tracked by reference at whatever slot holds it and updated by
* replacement. Useful for class instances and external objects (editors,
* scene graphs, Maps) and for record-shaped data updated wholesale. Sticky
* for the value's lifetime.
*/
var rawValuesUsed = false;
function isRawValue(value) {
	return rawValuesUsed && rawValues.has(value);
}
function markRawOne(v) {
	if (isWrappable(v)) {
		if (v[$TARGET] !== void 0) return;
		if (storeNextLookup.has(v)) throw new Error("shallow store: an ingested record is already tracked as a deep store — one value cannot present both wrapped and raw");
		rawValuesUsed = true;
		rawValues.add(v);
	}
}
function markRawIngest(container) {
	if (Array.isArray(container)) for (let i = 0, len = container.length; i < len; i++) markRawOne(container[i]);
	else for (const k in container) markRawOne(container[k]);
}
var OBJECT_PROTO = Object.prototype;
var wrappableProtos = /* @__PURE__ */ new WeakMap();
function isWrappable(obj) {
	if (obj == null || typeof obj !== "object" || Object.isFrozen(obj)) return false;
	const proto = Object.getPrototypeOf(obj);
	if (proto === OBJECT_PROTO || proto === null) return true;
	if (Array.isArray(obj)) return true;
	let wrappable = wrappableProtos.get(proto);
	if (wrappable === void 0) {
		wrappable = Object.prototype.toString.call(obj) === "[object Object]" && (typeof Node === "undefined" || !(obj instanceof Node));
		wrappableProtos.set(proto, wrappable);
	}
	return wrappable;
}
var writeOverride = false;
function setWriteOverride(value) {
	writeOverride = value;
}
function getWriteOverride() {
	return writeOverride;
}
function ownEnumerableKeys(o) {
	return Reflect.ownKeys(o).filter((k) => Object.prototype.propertyIsEnumerable.call(o, k));
}
/**
* Scope inheritance for late-created nodes: every live mark whose identity
* scope contains the owning record's raw — and, for keyed marks, whose key
* is this property — gets counted on the new node. Inherited marks live
* exactly as long as the scope's carrier — the release hook below drops
* them with the entry.
*/
function inheritAffectsMarks(node, raw, property) {
	for (const [carrier, entry] of affectsScopes) if (carrier._x?._affectsCount && entry.scope.has(raw) && (entry.key === void 0 || entry.key === property)) {
		GlobalQueue._markAffects(node);
		entry.inherited.push(node);
	}
}
var affectsScopes = /* @__PURE__ */ new Map();
/** Next-store node factory for affects carriers/slots: injected by the
* rewrite module (next targets alias the legacy field names, so everything
* here EXCEPT node creation works on them structurally). */
var nextAffectsNodeResolver = null;
function setNextAffectsNodeResolver(fn) {
	nextAffectsNodeResolver = fn;
}
/** Next-store optimistic view for the declaration walk (optimistic rows
* pushed before the declaration are in motion too — legacy reads its write
* overlays; next composes armed-node overrides). */
var nextOptimisticViewResolver = null;
function setNextOptimisticViewResolver(fn) {
	nextOptimisticViewResolver = fn;
}
/** @internal birth inheritance for nodes created inside a live mark window —
* exported for the rewrite's node factories. */
function affectsScopesLive() {
	return affectsScopes.size > 0;
}
/**
* Snapshots the identities reachable from `value` into `scope`, reading
* through write overlays (an optimistic row pushed before the declaration is
* in motion too). Untracked by construction: walks raw values, never traps.
* Every LIVE node under each reachable record — property leaves, `$TRACK`,
* and has-nodes — collects into `found`: those are the graph edges existing
* readers subscribed through, so the mark registers on them directly and
* rides the status rails to everything derived. (Nodes born later inherit
* from the scope in `getNode`.)
*/
function walkAffectsScope(value, entry, found, lookup, visited) {
	if (!isWrappable(value)) return;
	const target = value[$TARGET] || lookupTarget(value, lookup);
	let raw = target ? target.pb ?? target[STORE_VALUE] : value;
	if (visited.has(raw)) return;
	visited.add(raw);
	entry.scope.add(raw);
	if (target && target.pb) entry.scope.add(target[STORE_VALUE]);
	if (target && target.fam?.opt && nextOptimisticViewResolver) raw = nextOptimisticViewResolver(target, raw);
	if (target) {
		collectRecordNodes(target[STORE_NODE], found);
		collectRecordNodes(target[STORE_HAS], found);
		if (target.k) found.push(target.k);
		if (target.dk) found.push(target.dk);
		lookup = target.fam?.map ?? lookup ?? storeNextLookup;
	}
	if (Array.isArray(raw)) {
		for (let i = 0, len = raw.length; i < len; i++) walkAffectsScope(raw[i], entry, found, lookup, visited);
		const symbols = Object.getOwnPropertySymbols(raw);
		for (let i = 0, l = symbols.length; i < l; i++) {
			const desc = Object.getOwnPropertyDescriptor(raw, symbols[i]);
			if (!desc || desc.get) continue;
			walkAffectsScope(desc.value, entry, found, lookup, visited);
		}
	} else {
		const keys = Reflect.ownKeys(raw);
		for (let i = 0, l = keys.length; i < l; i++) {
			const desc = Object.getOwnPropertyDescriptor(raw, keys[i]);
			if (!desc || desc.get) continue;
			walkAffectsScope(desc.value, entry, found, lookup, visited);
		}
	}
}
/** All live signal nodes of one record's node map (string + symbol keyed). */
function collectRecordNodes(nodes, found) {
	if (!nodes) return;
	for (const key of Object.keys(nodes)) found.push(nodes[key]);
	const syms = Object.getOwnPropertySymbols(nodes);
	for (let i = 0, l = syms.length; i < l; i++) if (syms[i] !== $AFFECTS) found.push(nodes[syms[i]]);
}
/**
* Witness live mark coverage of a record into the active isPending() probe.
* Tracked reads don't need this — they go through real signal nodes, which
* carry marks directly (declaration walk or birth inheritance). This covers
* UNTRACKED probes reading through records whose nodes never materialized
* (no observer ever subscribed, so no node exists to carry the mark).
* Callers guard on `pendingCheckActive`, so plain reads never pay for this.
*
* @internal
*/
function witnessAffectsMark(target, property) {
	const own = target[STORE_NODE]?.[$AFFECTS];
	if (own?._x?._affectsCount) GlobalQueue._witnessAffects(own);
	if (affectsScopes.size) {
		let raw = target[STORE_VALUE];
		for (const [carrier, entry] of affectsScopes) if (carrier !== own && carrier._x?._affectsCount && (entry.key === void 0 || entry.key === property)) {
			let r = raw;
			for (;;) {
				if (entry.scope.has(r)) {
					GlobalQueue._witnessAffects(carrier);
					break;
				}
				const t = r?.[$TARGET];
				if (t === void 0) break;
				const backing = t.pb ?? t[STORE_VALUE];
				if (backing === r) break;
				r = backing;
			}
		}
	}
}
/**
* Resolves the store nodes an `affects()` declaration marks: with a `key`,
* the named slot's leaf node (upserted so the mark has an addressable
* carrier); without, the record's $AFFECTS carrier plus every LIVE node in
* its subtree (the edges existing readers subscribed through), with the
* subtree's identities snapshotted into the mark's scope so nodes created
* during the window — and untracked probes over captured proxies — resolve
* against it (#2882).
*
* @internal
*/
function getStoreAffectsNodes(target, key) {
	GlobalQueue._releaseAffectsScope ||= (node) => {
		const entry = affectsScopes.get(node);
		if (!entry) return;
		affectsScopes.delete(node);
		for (let i = 0; i < entry.inherited.length; i++) GlobalQueue._releaseAffectsMark(entry.inherited[i]);
	};
	if (key === void 0) {
		const carrier = nextAffectsNodeResolver(target, $AFFECTS);
		let entry = affectsScopes.get(carrier);
		if (!entry) affectsScopes.set(carrier, entry = {
			scope: /* @__PURE__ */ new Set(),
			inherited: []
		});
		const result = [carrier];
		walkAffectsScope(target[$PROXY], entry, result, target.fam?.map, /* @__PURE__ */ new Set());
		return result;
	}
	const node = target.n?.[key] ?? nextAffectsNodeResolver(target, key);
	let entry = affectsScopes.get(node);
	if (!entry) affectsScopes.set(node, entry = {
		scope: /* @__PURE__ */ new Set(),
		inherited: [],
		key
	});
	entry.scope.add(target[STORE_VALUE]);
	if (target.pb) entry.scope.add(target.pb);
	return [node];
}
/**
* The counting half of a mark, shared by direct registration and store-scope
* inheritance (a node created inside a live keyless mark's identity scope).
* A mark is ONLY this count: coverage of everything derived from the node is
* pull-derived by the verdict layer's `markWalk` (dep-graph reachability), so
* nothing is stored downstream and nothing can be stranded or stripped by
* mid-window recomputes.
*/
function markAffects(node) {
	ext(node)._affectsCount = (node._x?._affectsCount || 0) + 1;
	shiftAffectsMarks(1);
}
/**
* Boundary visual channel: within a transaction, a live mark holds Loading
* fallbacks / reveal ordering the way real in-flight async would — but the
* notification is tagged visibility-only at the source (`_markVisual`), so
* the root queue never registers reporters from it: marks are invisible to
* ALL completion and settlement accounting by construction. Boundaries hold
* the marked node in `_sources` while `_affectsCount` is live; the release
* sweep (finalizePureQueue re-checks boundary children after mark release)
* is the display-state update point. Ambient marks release inside the same
* flush that would surface them, before effects run — verdict-only, netting
* no visual change.
*/
function notifyMarkBoundaries(node) {
	if (!node._subs && !node._x?._child) return;
	const error = new NotReadyError(node);
	error._markVisual = true;
	const visited = /* @__PURE__ */ new Set();
	const visit = (sub) => {
		if (visited.has(sub)) return;
		visited.add(sub);
		if (sub._x?._notifyStatus) {
			sub._x._notifyStatus.call(sub, STATUS_PENDING, error);
			return;
		}
		forEachDependent(sub, visit);
	};
	forEachDependent(node, visit);
}
/**
* Registers one `affects()` mark on a node: counts it, records the
* registration with the current transaction (after initTransition the queue's
* batch IS the active transition, mirroring `_optimisticNodes`), re-derives
* every downstream verdict companion (the mark channel's only push — verdict
* pokes, not state), and notifies boundary display state. Both walks run on
* every registration (not just the first): subscribers gained since an
* earlier overlapping registration get covered, and dedup stops re-descent.
*/
function registerAffectsMark(node) {
	markAffects(node);
	globalQueue._batch._affectsNodes.push(node);
	GlobalQueue._repollVerdicts !== null && GlobalQueue._repollVerdicts(node);
	notifyMarkBoundaries(node);
	schedule();
}
/**
* Releases one registration. When the node's last mark drops, re-derives
* every downstream verdict through the settlement snap (committed, not
* transition-scoped — release runs inside queue finalization, where a
* setSignal would open a fresh override window that nothing settles).
*/
function releaseAffectsMark(node) {
	shiftAffectsMarks(-1);
	node._x._affectsCount--;
	if (!node._x._affectsCount) {
		GlobalQueue._repollVerdicts !== null && GlobalQueue._repollVerdicts(node, true);
		GlobalQueue._releaseAffectsScope?.(node);
	}
}
/**
* Releases one batch of affects marks (a settling transaction's, or the
* ambient batch at a plain flush end).
*/
function releaseAffectsMarks(nodes) {
	for (let i = 0; i < nodes.length; i++) releaseAffectsMark(nodes[i]);
	nodes.length = 0;
}
GlobalQueue._releaseAffectsMarks = releaseAffectsMarks;
GlobalQueue._markAffects = markAffects;
GlobalQueue._releaseAffectsMark = releaseAffectsMark;
function affects(target, key) {
	if (arguments.length > 2) {
		const message = "[INVALID_AFFECTS_TARGET] affects() takes a single optional key — extra keys are not a path. Mark each slot with its own affects(record, key) call, or pass the nested record itself: affects(state.user, \"name\").";
		emitDiagnostic({
			code: "INVALID_AFFECTS_TARGET",
			kind: "write",
			severity: "error",
			message
		});
		throw new Error(message);
	}
	const storeTarget = target?.[$TARGET];
	if (storeTarget) {
		const nodes = getStoreAffectsNodes(storeTarget, key);
		for (let i = 0; i < nodes.length; i++) registerAffectsMark(nodes[i]);
		return;
	}
	const node = target?.[$REFRESH];
	if (node) {
		if (key !== void 0) {
			const message = "[INVALID_AFFECTS_TARGET] affects() keys are only valid on store targets. An accessor is a single slot — pass it alone, or target the store record that owns the property.";
			emitDiagnostic({
				code: "INVALID_AFFECTS_TARGET",
				kind: "write",
				severity: "error",
				message,
				nodeName: node._name
			});
			throw new Error(message);
		}
		registerAffectsMark(node);
		return;
	}
	{
		const message = "[INVALID_AFFECTS_TARGET] affects() expects a Solid source accessor or a store node. Pass the store proxy (optionally with a property key) or the original accessor, not a wrapper function or an already-read value.";
		emitDiagnostic({
			code: "INVALID_AFFECTS_TARGET",
			kind: "write",
			severity: "error",
			message
		});
		throw new Error(message);
	}
}
/**
* Store rewrite — increment 2: plain deep stores with pending-backing writes.
* Contract: INTERNALS-STORE-STATE.md.
*
* Write model (RUL-1, unified): the first draft write to a target creates its
* pending backing `pb` — a descriptor-preserving CoW clone. The draft mutates
* `pb` natively (array methods, defineProperty, deletes all just work).
* Reads: drafts and owner-context reads see `pb`; context-free reads see the
* committed `b` until flush. At flush commit (core's storeCommitHook), each
* written target folds: diff old `b` vs new backing notifies exactly the
* changed keys through equality-gated nodes, then `b` becomes the new
* backing. Setter return-value replacement parks the UNOWNED incoming object
* in `pb` — adoption: fold swaps it in, ownership resets (2026-08-16c).
*
* Nodes carry no pending state — they are pure subscription points; `pb` is
* the pending home. Laziness: a written target with no subscriptions folds as
* a pointer swap with zero node work.
*/
/** Pre-shaped constructor for OBJECT proxy targets: V8 tips a bare `{}` into
* dictionary mode once ~19 named properties are assigned onto it (the #3044
* `ovl`/`del` fields crossed that line — every trap's field read became a
* hash lookup, a 15% deep-dbmon tick regression). Declaring every field in a
* constructor pre-allocates in-object slots so the map stays fast, with
* headroom for future fields. The prototype is reset to `Object.prototype`
* so proxy-forwarded semantics (getPrototypeOf, constructor) are exactly a
* plain object's. Array targets keep the bare-`[]` path — they must carry
* the array exotic class for `Array.isArray(proxy)`, and arrays store named
* fields off-object where this cliff does not apply. */
function TargetShape() {
	this.v = void 0;
	this.ch = void 0;
	this.pb = void 0;
	this.n = void 0;
	this.h = void 0;
	this.k = void 0;
	this.dk = void 0;
	this.u = void 0;
	this.pk = void 0;
	this.px = void 0;
	this.d = void 0;
	this.a = void 0;
	this.sc = void 0;
	this.nc = void 0;
	this.adopted = void 0;
	this.fam = void 0;
	this.s = void 0;
	this.ovl = void 0;
	this.del = void 0;
	this.wk = void 0;
}
TargetShape.prototype = Object.prototype;
function createTarget(value, parent, parentKey, fam = parent?.fam ?? null) {
	const t = Array.isArray(value) ? [] : new TargetShape();
	t.v = value;
	t.ch = value[$TARGET] !== void 0;
	t.pb = null;
	t.n = null;
	t.h = null;
	t.k = null;
	t.dk = null;
	t.u = parent;
	t.pk = parentKey;
	t.px = null;
	t.d = false;
	t.a = false;
	t.sc = false;
	t.nc = 0;
	t.adopted = false;
	t.fam = fam;
	t.s = false;
	t.ovl = false;
	t.del = null;
	t.wk = null;
	t.px = new Proxy(t, traps);
	t[$PROXY] = t.px;
	(fam?.map ?? storeNextLookup).set(value, t);
	return t;
}
function wrapNext(value, parent = null, parentKey = null, fam = parent?.fam ?? null) {
	if (rawValuesUsed && isRawValue(value)) return value;
	const existing = (fam?.map ?? storeNextLookup).get(value);
	if (existing !== void 0) return existing.px;
	const t = value[$TARGET];
	if (t !== void 0 && t.px === value) {
		if (fam === null || t.fam === fam) return value;
		return createTarget(value, parent, parentKey, fam).px;
	}
	return createTarget(value, parent, parentKey, fam).px;
}
/** Unwrap our own proxies to their current backing; leave everything else. */
function unwrapValue(v) {
	if (v == null || typeof v !== "object") return v;
	const t = v[$TARGET];
	if (t !== void 0 && t.px === v && t.v !== void 0) {
		if (t.ovl) materializePB(t);
		return t.pb ?? t.v;
	}
	return v;
}
function getNode(target, key, current) {
	const nodes = target.n ??= Object.create(null);
	let node = nodes[key];
	if (node === void 0) {
		const created = node = signal(current, {
			name: attrHooks !== null ? "store." + String(key) : void 0,
			equals: (a, b) => isEqual(a, b) || sameLogicalSlot(target, a, b),
			unobserved() {
				if (created._x?._affectsCount) return;
				if (target.n && target.n[key] === created) {
					delete target.n[key];
					target.nc--;
				}
			}
		}, target.fam?.node ?? void 0);
		created._config |= CONFIG_OWNED_WRITE;
		created.acc = isOwnAccessor(target.pb ?? target.v, key);
		created.px = void 0;
		created.pxv = void 0;
		if (target.fam?.opt) {
			ext(created)._overrideValue = NOT_PENDING;
			created._config |= CONFIG_OPTIMISTIC;
		}
		if (key !== $AFFECTS && affectsScopesLive()) inheritAffectsMarks(created, target.v, key);
		nodes[key] = node;
		target.nc++;
		markDescendants(target);
	}
	return node;
}
function sameLogicalSlot(target, a, b) {
	if (a === null || typeof a !== "object" || b === null || typeof b !== "object") return false;
	const map = target.fam?.map ?? storeNextLookup;
	const at = map.get(a);
	return at !== void 0 && at === map.get(b);
}
function getHasNode(target, key, present) {
	const nodes = target.h ??= Object.create(null);
	let node = nodes[key];
	if (node === void 0) {
		const created = node = signal(present, {
			equals: isEqual,
			unobserved() {
				if (created._x?._affectsCount) return;
				if (target.h && target.h[key] === created) delete target.h[key];
			}
		}, target.fam?.node ?? void 0);
		created._config |= CONFIG_OWNED_WRITE;
		if (target.fam?.opt) {
			ext(created)._overrideValue = NOT_PENDING;
			created._config |= CONFIG_OPTIMISTIC;
		}
		if (affectsScopesLive()) inheritAffectsMarks(created, target.v, key);
		nodes[key] = node;
		markDescendants(target);
	}
	return node;
}
function getKeySetNode(target) {
	let k = target.k;
	if (k === null) {
		const created = k = signal(0, {
			equals: false,
			unobserved() {
				if (target.k === created) target.k = null;
			}
		}, target.fam?.node ?? void 0);
		created._config |= CONFIG_OWNED_WRITE;
		if (target.fam?.opt) {
			ext(created)._overrideValue = NOT_PENDING;
			created._config |= CONFIG_OPTIMISTIC;
		}
		target.k = k;
		markDescendants(target);
	}
	return k;
}
function getDeepNode(target) {
	let dk = target.dk;
	if (dk === null) {
		const created = dk = signal(0, {
			equals: false,
			unobserved() {
				if (target.dk === created) target.dk = null;
			}
		}, target.fam?.node ?? void 0);
		created._config |= CONFIG_OWNED_WRITE;
		if (target.fam?.opt) {
			ext(created)._overrideValue = NOT_PENDING;
			created._config |= CONFIG_OPTIMISTIC;
		}
		if (affectsScopesLive()) inheritAffectsMarks(created, target.v, $TRACK);
		target.dk = dk;
		markDescendants(target);
	}
	return dk;
}
/** Deep-witness bump: any value/shape change on a record with a live deep()
* subscriber notifies it. One null check when unused. */
function bumpDeep(t) {
	if (t.dk !== null) setSignal(t.dk, 1);
}
function markDescendants(target) {
	let t = target;
	while (t && !t.d) {
		t.d = true;
		t = t.u;
	}
}
/** target → committed backing at batch start (the fold diff's old side). */
var foldOlds = /* @__PURE__ */ new Map();
var hookInstalled = false;
function cloneRaw(source, t) {
	const descs = Object.getOwnPropertyDescriptors(source);
	for (const key of Reflect.ownKeys(descs)) {
		const d = descs[key];
		if (key === "length" && Array.isArray(source)) continue;
		d.configurable = true;
		if (!d.get && !d.set) d.writable = true;
		else if (t) t.a = true;
	}
	return Array.isArray(source) ? Object.defineProperties([], descs) : Object.create(Object.getPrototypeOf(source), descs);
}
/** One-time own-accessor scan (Annex-B probes, no descriptor allocation);
* returns true when the container is plain data (overlay-safe). */
function scanAccessorsOnce(target) {
	const src = target.v;
	for (const key of Reflect.ownKeys(src)) if (lookupGetter.call(src, key) !== void 0 || lookupSetter.call(src, key) !== void 0) {
		target.a = true;
		break;
	}
	target.sc = true;
	return !target.a;
}
/** Downgrade a prototype-overlay pending backing to the clone path: builds
* the real container (committed + overlay writes − deletes) that fold will
* SWAP in as the committed backing, exactly as if the draft had started on
* the clone path. Consumers that need a complete container (reconcile's
* diff walks, drafts escaping into other storage) call this. */
function materializePB(target) {
	if (!target.ovl) return;
	const proto = target.pb;
	const clone = cloneRaw(target.v, target);
	for (const key of Reflect.ownKeys(proto)) {
		const d = Object.getOwnPropertyDescriptor(proto, key);
		if (d.get || d.set || !d.enumerable || !d.writable || !d.configurable) Object.defineProperty(clone, key, d);
		else clone[key] = d.value;
	}
	if (target.del !== null) {
		for (const key of target.del) delete clone[key];
		target.del = null;
	}
	const map = target.fam?.map ?? storeNextLookup;
	map.delete(proto);
	ownedRaw.add(clone);
	map.set(clone, target);
	target.pb = clone;
	target.ovl = false;
}
function ensurePB(target) {
	let pb = target.pb;
	if (pb === null) {
		if (target.fam === null && !Array.isArray(target.v) && (target.sc ? !target.a : scanAccessorsOnce(target))) {
			pb = target.pb = Object.create(target.v);
			target.ovl = true;
		} else pb = target.pb = cloneRaw(target.v, target);
		if (target.fam?.opt && !projectionWriteActive && !getWriteOverride()) {
			const nodes = target.n;
			if (nodes !== null) for (const key of Reflect.ownKeys(nodes)) {
				const node = nodes[key];
				if (hasActiveOverride(node)) pb[key] = unwrapOverride(node._x?._overrideValue);
			}
			const has = target.h;
			if (has !== null) for (const key of Reflect.ownKeys(has)) {
				const node = has[key];
				if (hasActiveOverride(node) && !unwrapOverride(node._x?._overrideValue)) delete pb[key];
			}
		}
		ownedRaw.add(pb);
		(target.fam?.map ?? storeNextLookup).set(pb, target);
		queueFold(target);
	}
	return pb;
}
/**
* Adoption (2026-08-16c): the incoming object becomes the committed backing
* IMMEDIATELY — reconcile is eagerly visible to every reader (shipped
* contract; only its notifications batch), unlike setter writes which stay
* pending until flush. Ownership resets (incoming is unowned/user data). Any
* staged draft clone folds into the diff and is discarded — next is the
* authoritative base (R21/R32).
*/
function adoptPB(target, incoming, eager = false) {
	if (!eager) {
		queueFold(target);
		target.adopted = true;
	}
	target.pb = null;
	target.ovl = false;
	target.del = null;
	target.wk = null;
	target.sc = false;
	target.a = false;
	target.v = incoming;
	target.ch = incoming[$TARGET] !== void 0;
	(target.fam?.map ?? storeNextLookup).set(incoming, target);
}
function queueFold(target) {
	if (foldOlds.has(target)) return;
	if (foldOlds.size === 0) {
		if (!hookInstalled) {
			hookInstalled = true;
			setStoreCommitHook(drainFolds);
		}
		schedule();
	}
	foldOlds.set(target, target.v);
}
/** Committed-time privatization for parent-chain slot updates (path copying). */
function privatizeCommitted(target) {
	if (ownedRaw.has(target.v)) return;
	const clone = cloneRaw(target.v, target);
	ownedRaw.add(clone);
	storeNextLookup.set(clone, target);
	target.v = clone;
	target.ch = false;
	if (target.u) {
		privatizeCommitted(target.u);
		target.u.v;
		target.u.v[target.pk] = target.v;
	}
}
function drainFolds() {
	if (foldOlds.size === 0) return;
	const entries = [...foldOlds];
	foldOlds.clear();
	for (const [t, old] of entries) {
		if (t.pb !== null) {
			let held = false;
			const pb = t.pb;
			const nodes = t.n;
			if (nodes !== null) {
				const wkh = t.wk;
				const keys = wkh === null || wkh === WK_ALL || t.a === true || !plainProto(t.ovl ? t.v : pb) ? Reflect.ownKeys(nodes) : wkh;
				for (const key of keys) {
					const node = nodes[key];
					if (node !== void 0 && node._pendingValue !== NOT_PENDING) {
						held = true;
						break;
					}
				}
			}
			if (held) {
				foldOlds.set(t, old);
				continue;
			}
			if (t.ovl) {
				privatizeCommitted(t);
				const v = t.v;
				for (const key of Reflect.ownKeys(pb)) {
					const d = Object.getOwnPropertyDescriptor(pb, key);
					if (d.get || d.set || !d.enumerable || !d.writable || !d.configurable) Object.defineProperty(v, key, d);
					else v[key] = d.value;
				}
				if (t.del !== null) {
					for (const key of t.del) delete v[key];
					t.del = null;
				}
				(t.fam?.map ?? storeNextLookup).delete(pb);
				t.pb = null;
				t.ovl = false;
				t.wk = null;
			} else {
				t.v = pb;
				t.ch = false;
				t.pb = null;
				t.wk = null;
			}
		}
		if (t.v === old) continue;
		if (t.u && t.u.v[t.pk] === old) {
			privatizeCommitted(t.u);
			t.u.v;
			t.u.v[t.pk] = t.v;
		}
		if (t.adopted) {
			t.adopted = false;
			notifyFold(t, old, t.v);
		}
	}
}
/**
* Setter-exit notification (write channel): diff the draft's pending backing
* against committed and setSignal every changed OBSERVED key — write-time
* notification with commit deferred to node commit, so transition holds,
* isPending, affects, and lane machinery ride the core natively (§3's
* "pending home = the node when a node exists"). Unobserved keys stay in the
* pending backing and fold directly at commit.
*/
/** Sentinel for `t.wk`: the written-keys bound is unusable this batch (an
* array length write implicitly deleted indices) — consumers full-scan. */
var WK_ALL = /* @__PURE__ */ new Set();
/** Plain-prototype check for the written-keys bound: prototype getters on
* class instances can derive from ANY field, so only plain-data containers
* may bound the notify to written keys. Overlay pbs chain to the COMMITTED
* object (#3044), so overlay plainness is judged on the committed proto. */
var plainProto = (o) => {
	const p = Object.getPrototypeOf(o);
	return p === Object.prototype || p === Array.prototype || p === null;
};
function notifyWrites(t) {
	let pb = t.pb;
	if (pb === null) return;
	if (t.fam?.opt) {
		if (!projectionWriteActive && !getWriteOverride()) {
			optHooks.notifyOptimisticWrites(t, pb);
			return;
		}
		if (!projectionWriteActive) {
			setProjectionWriteActive(true);
			try {
				notifyWrites(t);
			} finally {
				setProjectionWriteActive(false);
			}
			return;
		}
	}
	const old = t.v;
	if (DEV$1.hooks.onStoreNodeUpdate) {
		if (t.ovl) materializePB(t);
		pb = t.pb;
		for (const key of Reflect.ownKeys(pb)) {
			if (Array.isArray(pb) && key === "length") continue;
			const ov = old[key];
			const nv = pb[key];
			if (!isEqual(ov, nv)) DEV$1.hooks.onStoreNodeUpdate(t.px, key, nv, ov);
		}
		for (const key of Reflect.ownKeys(old)) {
			if (key in pb) continue;
			DEV$1.hooks.onStoreNodeUpdate(t.px, key, void 0, old[key]);
		}
	}
	const nodes = t.n;
	const wk0 = t.wk;
	const writtenKeys = wk0 === WK_ALL || t.a === true || !plainProto(t.ovl ? t.v : pb) ? null : wk0;
	if (nodes !== null) {
		const keys = writtenKeys ?? Reflect.ownKeys(nodes);
		for (const key of keys) {
			const node = nodes[key];
			if (node === void 0) continue;
			if (node.acc === true || hasOwn.call(pb, key) && lookupGetter.call(pb, key) !== void 0) {
				node.acc = isOwnAccessor(pb, key);
				const od = Object.getOwnPropertyDescriptor(old, key);
				const nd = Object.getOwnPropertyDescriptor(pb, key);
				if (od && (od.get || od.set) || nd && (nd.get || nd.set)) {
					if (od?.get !== nd?.get || od?.set !== nd?.set || od?.value !== nd?.value) setSignal(node, () => FORCE);
					continue;
				}
				if (!isEqual(od?.value, nd?.value)) setSignal(node, () => nd?.value);
				continue;
			}
			const nv = t.del !== null && t.del.has(key) ? void 0 : pb[key];
			setSignal(node, () => nv);
		}
	}
	const has = t.h;
	if (has !== null) for (const key of Reflect.ownKeys(has)) setSignal(has[key], key in pb && !(t.del !== null && t.del.has(key)));
	if (t.dk !== null) if (t.del !== null && t.del.size !== 0) bumpDeep(t);
	else for (const key of Reflect.ownKeys(pb)) {
		const nv = pb[key];
		const ov = old[key];
		if (nv !== null && typeof nv === "object" ? !targetsEqual(ov, nv) : !isEqual(ov, nv)) {
			bumpDeep(t);
			break;
		}
	}
	if (t.k !== null) {
		let changed;
		if (t.ovl) {
			changed = t.del !== null && t.del.size !== 0;
			if (!changed) {
				for (const key of Reflect.ownKeys(pb)) if (!hasOwn.call(old, key)) {
					changed = true;
					break;
				}
			}
		} else changed = Array.isArray(pb) && Array.isArray(old) ? arrayStructureChanged(old, pb) : membershipChanged(old, pb);
		if (changed) setSignal(t.k, (v) => v + 1);
	}
	if (t.fam !== null && t.pb !== null && getWriteOverride()) {
		const oldBacking = t.v;
		t.pb = null;
		t.wk = null;
		t.v = pb;
		t.ch = false;
		if (t.u && t.u.v[t.pk] === oldBacking) {
			privatizeCommitted(t.u);
			t.u.v;
			t.u.v[t.pk] = pb;
		}
	}
}
var FORCE = Symbol();
/** Same logical slot: both values resolve to one (re-pointed) child target —
* adoption preserved identity, so the slot did not change (R9). */
function targetsEqual(ov, nv) {
	if (ov === null || typeof ov !== "object") return false;
	const ot = storeNextLookup.get(ov);
	return ot !== void 0 && ot === storeNextLookup.get(nv);
}
function arrayStructureChanged(old, neu) {
	if (old.length !== neu.length) return true;
	for (let i = 0; i < neu.length; i++) {
		const ov = old[i];
		const nv = neu[i];
		if (!isEqual(ov, nv) && !targetsEqual(ov, nv)) return true;
	}
	return false;
}
function membershipChanged(old, neu) {
	const nk = Reflect.ownKeys(neu);
	if (Reflect.ownKeys(old).length !== nk.length) return true;
	for (const key of nk) if (!(key in old)) return true;
	return false;
}
/**
* The fold diff walks SUBSCRIPTION KEYS ONLY (legacy parity: `for key in
* nodes`): nodes exist exactly where something tracked, so unobserved data
* costs nothing here regardless of object size. Accessor safety rides the
* sticky `t.a` flag — a node's key was necessarily read, so the get trap has
* already seen whether it is an accessor.
*/
/** One node's fold notification (shared by notifyFold's walk and the fused
* adoption walk): accessor-aware compare + equality/identity-gated setSignal. */
function notifyKeyDiff(node, key, old, neu, probe = true) {
	if (node.acc === true || probe && hasOwn.call(neu, key) && lookupGetter.call(neu, key) !== void 0) {
		node.acc = isOwnAccessor(neu, key);
		const od = Object.getOwnPropertyDescriptor(old, key);
		const nd = Object.getOwnPropertyDescriptor(neu, key);
		if (od && (od.get || od.set) || nd && (nd.get || nd.set)) {
			if (od?.get !== nd?.get || od?.set !== nd?.set || od?.value !== nd?.value) setSignal(node, () => FORCE);
			return;
		}
		const ov = od?.value;
		const nv = nd?.value;
		if (!isEqual(ov, nv) && !targetsEqual(ov, nv)) setSignal(node, typeof nv === "function" ? () => nv : nv);
	} else {
		const ov = old[key];
		const nv = neu[key];
		if (!isEqual(ov, nv) && !targetsEqual(ov, nv)) setSignal(node, typeof nv === "function" ? () => nv : nv);
	}
}
/** Accessor-flag probe for the fused walk's early-continue (accessor keys
* can never identity-skip: their VALUE is the descriptor's product). */
function hasAccessorFlag(node) {
	return node.acc === true;
}
/** Fused-walk per-key notification with values already in hand: the caller
* fetched both sides and handled the identity skip; this applies the
* accessor branch (cached flag only — reconcile channel) or the plain
* equality/identity-gated write. */
function notifyKeyValue(node, key, ov, nv, old, neu) {
	if (node.acc === true) {
		notifyKeyDiff(node, key, old, neu, false);
		return;
	}
	if (!isEqual(ov, nv) && !targetsEqual(ov, nv)) setSignal(node, typeof nv === "function" ? () => nv : nv);
}
/** Presence + membership halves of a fold notification (shared tail). */
function notifyFoldTail(t, old, neu) {
	const has = t.h;
	if (has !== null) for (const key of Reflect.ownKeys(has)) setSignal(has[key], key in neu);
	if (t.k !== null) {
		if (Array.isArray(neu) && Array.isArray(old) ? arrayStructureChanged(old, neu) : membershipChanged(old, neu)) setSignal(t.k, (v) => v + 1);
	}
}
function notifyFold(t, old, neu) {
	if (t.dk !== null && old !== neu) bumpDeep(t);
	if (t.fam?.opt && !projectionWriteActive) {
		setProjectionWriteActive(true);
		try {
			notifyFold(t, old, neu);
		} finally {
			setProjectionWriteActive(false);
		}
		return;
	}
	const nodes = t.n;
	if (nodes !== null) for (const key of Reflect.ownKeys(nodes)) notifyKeyDiff(nodes[key], key, old, neu);
	const has = t.h;
	if (has !== null) for (const key of Reflect.ownKeys(has)) setSignal(has[key], key in neu);
	if (t.k !== null) {
		if (Array.isArray(neu) && Array.isArray(old) ? arrayStructureChanged(old, neu) : membershipChanged(old, neu)) setSignal(t.k, (v) => v + 1);
	}
}
/** >0 while inside a setter: writes allowed, reads are read-your-writes. */
var writing = 0;
/** Write scope keys (a family object or a plain store's root target): draft
* semantics — write permission, read-your-writes, tracking suppression —
* apply ONLY to targets under a scope being written. Reads of OTHER stores
* inside a setter track normally (they are dependencies: a projection derive
* reading another store must link it). */
var writeScopes = null;
function scopeKey(target) {
	if (target.fam !== null) return target.fam;
	let t = target;
	while (t.u !== null) t = t.u;
	return t;
}
function inDraft(target) {
	return writeScopes !== null && writeScopes.has(scopeKey(target));
}
/** Shallow serve rule (#2932): raw-marked data serves VERBATIM, but a
* store-proxy slot value gets a boundary wrapper in THIS store's own family —
* write isolation through derived chains (downstream writes must never land
* upstream). markRawOne skips proxies for exactly this reason. */
function serveShallow(target, key, v) {
	if (v !== null && typeof v === "object" && v[$TARGET] !== void 0) return draftServe(target, wrapNext(v, target, key));
	return v;
}
/** Draft reads extend write permission to reachable stores (legacy Writing
* semantics: wrapping a child through a draft get admits it — cross-store
* writes like `s.inner.a = 10` work when `inner` is another store's proxy). */
function draftServe(target, proxy) {
	if (writeScopes !== null && inDraft(target)) {
		const ct = proxy?.[$TARGET];
		if (ct !== void 0 && ct.v !== void 0) writeScopes.add(scopeKey(ct));
	}
	return proxy;
}
/** Targets written during the current (outermost) setter — notified at exit. */
var pendingNotify = /* @__PURE__ */ new Set();
var UNSAFE_KEYS = /* @__PURE__ */ new Set([
	"__proto__",
	"prototype",
	"constructor"
]);
/** Mirror of core read()'s context rule: the OWNER context (not the tracking
* observer) decides pending visibility, with Roots resolving to their parent
* computed (#2687 — untracked reads inside mapArray Roots see in-flight
* values mid-flush). CHILDREN_FORBIDDEN execution scopes (createTrackedEffect
* / onSettled callbacks) get COMMITTED visibility (#3006), same as core. */
function inOwnerContext() {
	const c = getOwner();
	if (c === null) return false;
	const eff = c._root ? c._parentComputed : c;
	return eff != null && !(eff._config & CONFIG_CHILDREN_FORBIDDEN);
}
/** A pending fold is transition-held when any written node's parked value is
* stamped by a live transition (a plain batch parking — the lazy-recompute
* read case — has no transition stamp and serves fresh). */
function foldHeld(target) {
	const nodes = target.n;
	if (nodes === null) return false;
	for (const key of Reflect.ownKeys(nodes)) {
		const node = nodes[key];
		if (node._pendingValue !== NOT_PENDING && node._transition != null && node._transition._done !== true) return true;
	}
	return false;
}
function readSource(target) {
	if (target.pb !== null && (inDraft(target) || getWriteOverride() || inOwnerContext() || target.fam !== null && !foldHeld(target))) return target.pb;
	return target.v;
}
var hasOwn = Object.prototype.hasOwnProperty;
var lookupGetter = Object.prototype.__lookupGetter__;
var lookupSetter = Object.prototype.__lookupSetter__;
function isOwnAccessor(src, key) {
	return hasOwn.call(src, key) && (lookupGetter.call(src, key) !== void 0 || lookupSetter.call(src, key) !== void 0);
}
/** Authoritative-write wrapper exported for the optimistic module: sets the
* scheduler's projectionWriteActive through THIS module's binding (proven to
* share the instance core reads — cross-module live-binding writes from other
* store modules were observed not to propagate under the test transform). */
function runAuthoritative(fn) {
	const was = projectionWriteActive;
	setProjectionWriteActive(true);
	try {
		return fn();
	} finally {
		setProjectionWriteActive(was);
	}
}
/** Active optimistic override on an armed node (armed slot idles at
* NOT_PENDING; undefined = unarmed plain node). */
function hasActiveOverride(node) {
	return node._x?._overrideValue !== void 0 && node._x?._overrideValue !== NOT_PENDING;
}
/** Context-aware node view for reads outside tracking: active override >
* held pending (owner context) > the BACKING value. Committed truth lives in
* the backing (single-home rule, O6) — node `_value` is never served here,
* so a lazy recompute's landing is immediately visible to the untracked
* reader that forced it (backing commits eagerly; node values fold at flush).
* FORCE sentinels never surface (they only bump subscribers of accessor
* keys, which are served by the trap, not the node). */
function nodeValue(node, backing) {
	const v = hasActiveOverride(node) ? unwrapOverride(node._x?._overrideValue) : node._pendingValue !== NOT_PENDING && inOwnerContext() ? node._pendingValue : backing;
	return v === FORCE ? backing : v;
}
/** Serve an own data key: node-first when a node exists (pending visibility,
* holds, lanes ride the node); backing otherwise. Chained backings (§7b: the
* backing IS another store's proxy) serve the read-through value — the outer
* node is linked only for adoption-swap notification, its value never
* shadows the live chain. */
function serveDataKey(target, key, backingValue, src, node) {
	const chained = target.ch && src === target.v;
	let v = backingValue;
	if (key === "length" && target.fam?.opt === true && !chained && Array.isArray(src)) {
		if (!inDraft(target)) {
			const node = target.n?.length;
			if (node !== void 0) {
				if (getObserver() !== null) read(node);
			} else if (getObserver() !== null) read(getNode(target, key, backingValue));
		}
		return optHooks.optimisticView(target, src).length;
	}
	if (inDraft(target)) {
		if (target.fam?.opt && target.pb === null) {
			const node = target.n?.[key];
			if (node !== void 0 && hasActiveOverride(node)) v = unwrapOverride(node._x?._overrideValue);
		}
	} else if (node !== void 0) {
		if (getObserver() !== null) {
			let nv = readNodeFast(node);
			if (nv === READ_SLOW) nv = read(node);
			if (!chained || hasActiveOverride(node)) v = nv === FORCE ? backingValue : nv;
		} else if (!chained || hasActiveOverride(node)) v = nodeValue(node, backingValue);
	} else if (getObserver() !== null) read(getNode(target, key, backingValue));
	if (target.s) return serveShallow(target, key, v);
	if (node !== void 0) {
		if (node.pxv === v && v !== void 0) return draftServe(target, node.px);
		if (!isWrappable(v)) return v;
		const p = wrapNext(v, target, key);
		node.px = p;
		node.pxv = v;
		return draftServe(target, p);
	}
	if (!isWrappable(v)) return v;
	return draftServe(target, wrapNext(v, target, key));
}
/** §6c store-wide status gate for reads that DON'T flow through a node:
* untracked/raw fallthrough must still throw while the derive is
* uninitialized (seed invisibility, proj R23) or errored (memo parity).
* TRACKED reads never call this — store nodes carry `_firewall`, so core
* read() links the node and throws the firewall's error itself (the node
* link is what wakes async-memo readers when the landing writes values;
* the firewall link rides the same read). */
function firewallGate(target) {
	if (projectionWriteActive || getWriteOverride()) return;
	const fw = target.fam?.node;
	if (fw != null && fw._statusFlags & 6) read(fw);
}
var traps = {
	get(target, key, receiver) {
		if (typeof key !== "string") {
			if (key === $TARGET) return target;
			if (key === $PROXY) return receiver;
			if (key === $REFRESH) return target.fam?.node ?? void 0;
			if (key === $TRACK) {
				if (pendingCheckActive) witnessAffectsMark(target, key);
				if (target.fam !== null && getObserver() === null && !inDraft(target)) firewallGate(target);
				if (!inDraft(target) && getObserver() !== null) {
					read(getKeySetNode(target));
					const srcT = readSource(target);
					if (srcT[$TARGET] !== void 0) srcT[$TRACK];
				}
				return;
			}
		}
		if (pendingCheckActive) witnessAffectsMark(target, key);
		if (target.fam !== null && getObserver() === null && !inDraft(target)) firewallGate(target);
		const src = readSource(target);
		if (target.del !== null && src === target.pb && target.del.has(key)) {
			if (!inDraft(target) && getObserver() !== null) read(getNode(target, key, void 0));
			return;
		}
		if (target.ch === false && writeScopes === null) {
			const nodeH = target.n?.[key];
			if (nodeH !== void 0 && nodeH.acc !== true && getObserver() !== null) {
				let nv = readNodeFast(nodeH);
				if (nv === READ_SLOW) nv = read(nodeH);
				if (nv === null || typeof nv !== "object") return nv;
				if (target.s) return serveShallow(target, key, nv);
				if (nodeH.pxv === nv) return nodeH.px;
				if (isWrappable(nv)) {
					const p = wrapNext(nv, target, key);
					nodeH.px = p;
					nodeH.pxv = nv;
					return p;
				}
				return nv;
			}
		}
		if (strictRead && !inDraft(target) && typeof key === "string" && getObserver() === null) {
			if ((target.fam?.node?._statusFlags ?? 0) & STATUS_PENDING) throwPendingUntrackedRead(strictRead, { nodeName: key });
			warnStrictReadUntracked(strictRead, {
				nodeName: key,
				data: {
					strictRead,
					property: key,
					source: "store"
				}
			});
		}
		const node0 = target.n?.[key];
		if (node0 !== void 0 ? node0.acc === true : !inDraft(target) && getObserver() !== null && isOwnAccessor(src, key)) {
			if (!inDraft(target) && getObserver() !== null) read(node0 ?? getNode(target, key, void 0));
			const v = Reflect.get(src, key, receiver);
			if (target.s) return serveShallow(target, key, v);
			return isWrappable(v) ? draftServe(target, wrapNext(v, target, key)) : v;
		}
		const viewOvl = target.ovl && src === target.pb;
		if ((key === "constructor" || key === "__proto__" || key === "prototype") && !hasOwn.call(src, key) && !(viewOvl && hasOwn.call(target.v, key))) return void 0;
		let v = src[key];
		if (v === void 0 ? !hasOwn.call(src, key) && !(viewOvl && hasOwn.call(target.v, key)) : false) {
			v = Reflect.get(src, key, receiver);
			if (typeof v === "function") return v;
			if (v === void 0 && !inDraft(target)) {
				if (getObserver() !== null) read(getNode(target, key, void 0));
				const node = target.n?.[key];
				if (node) {
					const nv = nodeValue(node, void 0);
					if (target.s) return serveShallow(target, key, nv);
					return isWrappable(nv) ? draftServe(target, wrapNext(nv, target, key)) : nv;
				}
			} else if (v === void 0 && inDraft(target) && target.fam?.opt && target.pb === null) {
				const node = target.n?.[key];
				if (node !== void 0 && hasActiveOverride(node)) v = unwrapOverride(node._x?._overrideValue);
			}
			if (target.s) return serveShallow(target, key, v);
			return isWrappable(v) ? draftServe(target, wrapNext(v, target, key)) : v;
		}
		if (typeof v === "function" && !hasOwn.call(src, key) && !(viewOvl && hasOwn.call(target.v, key))) return v;
		return serveDataKey(target, key, v, src, node0);
	},
	has(target, key) {
		if (key === $TARGET || key === $PROXY || key === $TRACK) return true;
		if (pendingCheckActive) witnessAffectsMark(target, key);
		if (target.fam !== null && getObserver() === null && !inDraft(target)) firewallGate(target);
		const src = readSource(target);
		let present = key in src;
		if (present && target.del !== null && src === target.pb && target.del.has(key)) present = false;
		if (!inDraft(target)) if (getObserver() !== null) {
			const node = getHasNode(target, key, present);
			const nv = read(node);
			if (hasActiveOverride(node)) present = !!nv;
		} else {
			const node = target.h?.[key];
			if (node !== void 0 && hasActiveOverride(node)) present = !!unwrapOverride(node._x?._overrideValue);
		}
		else if (target.fam?.opt && target.pb === null) {
			const node = target.h?.[key];
			if (node !== void 0 && hasActiveOverride(node)) present = !!unwrapOverride(node._x?._overrideValue);
		}
		return present;
	},
	ownKeys(target) {
		if (pendingCheckActive) witnessAffectsMark(target);
		if (target.fam !== null && getObserver() === null && !inDraft(target)) firewallGate(target);
		if (!inDraft(target) && getObserver() !== null) read(getKeySetNode(target));
		const src = readSource(target);
		let keys;
		if (target.ovl && src === target.pb) {
			keys = Reflect.ownKeys(target.v);
			const del = target.del;
			if (del !== null && del.size !== 0) keys = keys.filter((key) => !del.has(key));
			for (const key of Reflect.ownKeys(src)) if (!hasOwn.call(target.v, key)) keys.push(key);
		} else keys = Reflect.ownKeys(src);
		if (target.fam?.opt && target.h !== null && (!inDraft(target) || target.pb === null)) {
			let set = null;
			for (const key of Reflect.ownKeys(target.h)) {
				const node = target.h[key];
				if (!hasActiveOverride(node)) continue;
				set ??= new Set(keys);
				if (unwrapOverride(node._x?._overrideValue)) set.add(key);
				else set.delete(key);
			}
			if (set !== null) return [...set];
		}
		return keys;
	},
	getOwnPropertyDescriptor(target, key) {
		const srcD = readSource(target);
		let desc = Object.getOwnPropertyDescriptor(srcD, key);
		if (target.ovl && srcD === target.pb) {
			if (target.del !== null && target.del.has(key)) return void 0;
			if (desc === void 0) desc = Object.getOwnPropertyDescriptor(target.v, key);
		}
		if (target.fam?.opt && !inDraft(target)) {
			const node = target.h?.[key];
			if (node !== void 0 && hasActiveOverride(node)) {
				if (!unwrapOverride(node._x?._overrideValue)) return void 0;
				if (desc === void 0) {
					const vn = target.n?.[key];
					return {
						value: vn !== void 0 ? nodeValue(vn, void 0) : void 0,
						writable: true,
						enumerable: true,
						configurable: true
					};
				}
			}
		}
		if (desc === void 0) return void 0;
		if (!(key === "length" && Array.isArray(target))) desc.configurable = true;
		return desc;
	},
	set(target, key, value) {
		const draft = inDraft(target);
		const override = !draft && getWriteOverride();
		if (!draft && !override) return true;
		if (key === "__proto__") return true;
		const uv = target.s ? value : unwrapValue(value);
		const pb = ensurePB(target);
		pendingNotify.add(target);
		if (Array.isArray(pb)) {
			if (key === "length") target.wk = WK_ALL;
			else if (target.wk !== WK_ALL) {
				const wk = target.wk ??= /* @__PURE__ */ new Set();
				wk.add(key);
				wk.add("length");
			}
		} else if (target.wk !== WK_ALL) (target.wk ??= /* @__PURE__ */ new Set()).add(key);
		if (UNSAFE_KEYS.has(key)) {
			Object.defineProperty(pb, key, {
				value: uv,
				writable: true,
				enumerable: true,
				configurable: true
			});
			if (target.del !== null) target.del.delete(key);
			return true;
		}
		if (target.ovl && !hasOwn.call(pb, key)) Object.defineProperty(pb, key, {
			value: uv,
			writable: true,
			enumerable: true,
			configurable: true
		});
		else pb[key] = uv;
		if (target.del !== null) target.del.delete(key);
		if (target.s && uv !== null && typeof uv === "object") markRawOne(uv);
		if (override) notifyWrites(target);
		return true;
	},
	defineProperty(target, key, desc) {
		const draft = inDraft(target);
		const override = !draft && getWriteOverride();
		if (!draft && !override) return true;
		if (key === "__proto__") return true;
		if (desc.get || desc.set) target.a = true;
		if ("value" in desc) desc = {
			...desc,
			value: unwrapValue(desc.value)
		};
		const pb = ensurePB(target);
		pendingNotify.add(target);
		if (target.wk !== WK_ALL) (target.wk ??= /* @__PURE__ */ new Set()).add(key);
		Object.defineProperty(pb, key, desc);
		if (target.del !== null) target.del.delete(key);
		if (override) notifyWrites(target);
		return true;
	},
	deleteProperty(target, key) {
		const draft = inDraft(target);
		const override = !draft && getWriteOverride();
		if (!draft && !override) return true;
		const pb = ensurePB(target);
		pendingNotify.add(target);
		if (target.wk !== WK_ALL) (target.wk ??= /* @__PURE__ */ new Set()).add(key);
		delete pb[key];
		if (target.ovl && hasOwn.call(target.v, key)) (target.del ??= /* @__PURE__ */ new Set()).add(key);
		if (override) notifyWrites(target);
		return true;
	}
};
/** Low-level setter primitive: opens write mode on a next proxy, runs `fn`,
* emits write-time notifications at outermost exit, applies returned
* replacements as adoptions. `guard=false` skips the owned-scope dev guard —
* projection recomputes legitimately write from inside their computed. */
function storeSetterNext(proxy, fn, guard = true) {
	if (guard) devGuardStoreSetterWrite();
	const target = proxy[$TARGET];
	const prevScopes = writeScopes;
	writeScopes = /* @__PURE__ */ new Set();
	writeScopes.add(scopeKey(target));
	writing++;
	let result;
	try {
		result = fn(proxy);
	} finally {
		writing--;
		writeScopes = prevScopes;
		if (writing === 0 && pendingNotify.size) {
			const touched = [...pendingNotify];
			pendingNotify.clear();
			for (const t of touched) notifyWrites(t);
		}
	}
	if (result !== void 0 && result !== proxy && isWrappable(result)) if (target.fam?.opt && !projectionWriteActive && !getWriteOverride()) optHooks.notifyOptimisticWrites(target, unwrapValue(result));
	else adoptPB(target, unwrapValue(result));
}
setNextAffectsNodeResolver((t, key) => key === $AFFECTS ? getNode(t, $AFFECTS, void 0) : getNode(t, key, (t.pb ?? t.v)[key]));
function createStoreNext(init, shallow = false) {
	if (shallow && true) {
		const existing = storeNextLookup.get(init);
		if (existing !== void 0 && !existing.s) throw new Error("createStore({ shallow }): value is already tracked as a deep store");
		if (init[$TARGET]) throw new Error("createStore({ shallow }): value is already a store proxy");
	}
	const proxy = wrapNext(init);
	if (shallow) {
		proxy[$TARGET].s = true;
		markRawIngest(init);
	}
	registerGraph(proxy, getOwner());
	const setter = (fn) => storeSetterNext(proxy, fn);
	return [proxy, setter];
}
/** Tracking deep snapshot (`deep()` for next targets): subscribes to the
* key-set and every property node at every reachable level, then returns the
* plain view. Shared references and cycles handled via the visited set. */
function deepNext(value) {
	const t0 = value?.[$TARGET];
	if (t0 === void 0 || t0.px !== value) return value;
	const visited = /* @__PURE__ */ new Set();
	const walkT = (t) => {
		const src = readSource(t);
		if (visited.has(src)) return;
		visited.add(src);
		read(getKeySetNode(t));
		read(getDeepNode(t));
		const map = t.fam?.map ?? storeNextLookup;
		for (const key of Reflect.ownKeys(src)) {
			const desc = Object.getOwnPropertyDescriptor(src, key);
			if (desc === void 0) continue;
			if (desc.get || desc.set) {
				t.a = true;
				continue;
			}
			const child = desc.value;
			if (child === null || typeof child !== "object") continue;
			let ct = child[$TARGET] ?? map.get(child);
			if (ct === void 0) {
				if (!isWrappable(child)) continue;
				wrapNext(child, t, key);
				ct = map.get(child);
				if (ct === void 0) continue;
			}
			walkT(ct);
		}
	};
	walkT(t0);
	return snapshotNext(value);
}
/**
* Snapshot with per-object registration resolution (RUL-12 DAG ruling): every
* reachable wrappable resolves through its target's CURRENT backing, so
* privatized subtrees are seen through any parent path. Identity-preserving:
* a subtree with no substitutions below returns its own object (zero copy for
* settled, never-diverged graphs).
*/
function snapshotNext(value) {
	const t = value?.[$TARGET];
	return snapshotWalk(value, /* @__PURE__ */ new Map(), t?.fam ?? null);
}
function snapshotWalk(value, seen, fam) {
	if (value === null || typeof value !== "object") return value;
	let src = value;
	let optOwners = null;
	for (;;) {
		let t = src?.[$TARGET]?.v !== void 0 ? src[$TARGET] : void 0;
		if (t === void 0 && fam !== null) t = fam.map.get(src);
		if (t === void 0) t = storeNextLookup.get(src);
		if (t === void 0) break;
		if (t.fam !== null) fam = t.fam;
		if (t.fam?.opt === true) (optOwners ??= []).push(t);
		if (t.ovl) materializePB(t);
		const backing = t.pb ?? t.v;
		if (backing === src) break;
		src = backing;
	}
	if (!isWrappable(src)) return src;
	if (optOwners !== null) {
		let view = src;
		for (let i = optOwners.length - 1; i >= 0; i--) view = optHooks.optimisticView(optOwners[i], view);
		if (view !== src) {
			const cachedView = seen.get(src);
			if (cachedView !== void 0) return cachedView;
			const isArr = Array.isArray(view);
			const copy = isArr ? [] : Object.create(Object.getPrototypeOf(view));
			seen.set(src, copy);
			for (const key of Reflect.ownKeys(view)) {
				if (isArr && key === "length") continue;
				const cv = view[key];
				copy[key] = cv !== null && typeof cv === "object" ? snapshotWalk(cv, seen, fam) : cv;
			}
			if (isArr) copy.length = view.length;
			return copy;
		}
	}
	const cached = seen.get(src);
	if (cached !== void 0) return cached;
	if (ownedRaw.has(src)) {
		const isArr = Array.isArray(src);
		const copy = isArr ? [] : Object.create(Object.getPrototypeOf(src));
		seen.set(src, copy);
		for (const key of Reflect.ownKeys(src)) {
			if (isArr && key === "length") continue;
			const desc = Object.getOwnPropertyDescriptor(src, key);
			if (typeof key === "symbol" && !desc.enumerable) continue;
			if (desc.get || desc.set) {
				Object.defineProperty(copy, key, desc);
				continue;
			}
			const cv = desc.value;
			const walked = cv !== null && typeof cv === "object" ? snapshotWalk(cv, seen, fam) : cv;
			if (desc.enumerable && desc.writable && desc.configurable) copy[key] = walked;
			else Object.defineProperty(copy, key, {
				...desc,
				value: walked
			});
		}
		if (isArr && copy.length !== src.length) copy.length = src.length;
		return copy;
	}
	seen.set(src, src);
	let copy = null;
	for (const key of Reflect.ownKeys(src)) {
		const desc = Object.getOwnPropertyDescriptor(src, key);
		if (!desc || desc.get || desc.set) continue;
		const cv = desc.value;
		if (cv === null || typeof cv !== "object") continue;
		const walked = snapshotWalk(cv, seen, fam);
		if (walked !== cv) {
			if (copy === null) {
				copy = Array.isArray(src) ? [...src] : Object.create(Object.getPrototypeOf(src), Object.getOwnPropertyDescriptors(src));
				seen.set(src, copy);
			}
			copy[key] = walked;
		}
	}
	return copy ?? src;
}
/**
* Store rewrite — reconcile, the adoption channel (INTERNALS-STORE-STATE.md
* §3, decision 2026-08-16c). Reconcile never merge-writes: it adopts `next`
* as the authoritative pending backing at every proxied level (pointer swap
* folded at flush commit), notification riding the fold's descriptor diff.
*
* Structural optimizations (all kept, per 2026-08-17 morning ruling):
* - Identity skip with completed proof: `incoming === backing && !owned` —
*   sound because input is immutable by convention (R2a) and ownership marks
*   the only writer the convention doesn't cover (us). Fixes FINDING-1.
* - Reachability pruning: descent happens only where a child TARGET exists
*   (proxies exist only where read) — never-subscribed subtrees are never
*   walked (recon-snap R17), while a subscriber deep below an untracked path
*   keeps its chain walkable because wrapping created the intermediate
*   targets (recon-snap R16).
* - Keyed matching ported semantics: key-matched rows keep proxy identity;
*   key mismatch detaches (fresh proxy on next read, recon-snap R18);
*   keyless items fall back positional; null/primitive slots are legal
*   members (R11). Kind changes replace wholesale (R10).
*/
function reconcileNextState(value, state, key, replace = false) {
	if (state == null) throw new Error("Cannot reconcile null or undefined state");
	const t = state?.[$TARGET];
	if (t === void 0 || t.px !== state) throw new Error("reconcile target is not a store proxy");
	if (t.ovl) materializePB(t);
	let keyFn = key === null ? null : typeof key === "string" ? (item) => item?.[key] : key;
	if (replace && value !== state && value?.[$TARGET] !== void 0) {
		if ((t.pb ?? t.v) === value) return;
		adoptPB(t, value);
		return;
	}
	const incoming = unwrapValue(value);
	if (keyFn) {
		const eq = keyFn(t.pb ?? t.v);
		if (eq !== void 0 && keyFn(incoming) !== eq) {
			if (!replace) throw new Error("Cannot reconcile states with different identity");
			(t.fam?.map ?? storeNextLookup).delete(t.pb ?? t.v);
			adoptPB(t, incoming);
			return;
		}
	}
	if (t.fam?.opt === true && !projectionWriteActive && !getWriteOverride()) {
		optHooks.applyTentative(t, incoming, keyFn);
		return;
	}
	applyAdopt(t, incoming, keyFn, replace);
}
function applyAdopt(t, incoming, keyFn, proj = false) {
	const prev = t.pb ?? t.v;
	if (incoming === prev && !ownedRaw.has(prev)) return;
	const fam = t.fam;
	const prevView = fam?.opt === true ? optHooks.optimisticView(t, prev) : prev;
	const nextArr = Array.isArray(incoming);
	const eager = fam === null;
	const shallow = t.s === true;
	const old = t.v;
	adoptPB(t, incoming, eager);
	if (shallow) markRawIngest(incoming);
	if (Array.isArray(prevView) !== nextArr) {
		if (eager) notifyFold(t, old, incoming);
		return;
	}
	if (nextArr) {
		const prevRows = prevView;
		const nextRows = incoming;
		const nodes = eager ? t.n : null;
		let nodesHit = 0;
		if (keyFn && !shallow) {
			const plen = prevRows.length;
			const nlen = nextRows.length;
			let dkBumpedA = false;
			let i = 0;
			for (const end = Math.min(plen, nlen); i < end; i++) {
				const nv = nextRows[i];
				const pvRaw = prevRows[i];
				if (pvRaw !== nv && !(pvRaw !== null && typeof pvRaw === "object" && nv !== null && typeof nv === "object" && keyFn(pvRaw) === keyFn(nv))) break;
				if ((pvRaw !== nv || nv !== null && typeof nv === "object" && ownedRaw.has(nv)) && nv !== null && typeof nv === "object") descend(unwrapValue(pvRaw), nv, keyFn, fam, proj);
				if (t.dk !== null && !dkBumpedA && !(nv !== null && typeof nv === "object" ? targetsEqual(pvRaw, nv) : isEqual(pvRaw, nv))) {
					bumpDeep(t);
					dkBumpedA = true;
				}
				if (nodes !== null) {
					const node = nodes[i];
					if (node !== void 0) {
						nodesHit++;
						notifyKeyValue(node, i, old[i], nv, old, incoming);
					}
				}
			}
			if (t.dk !== null && !dkBumpedA && i < nextRows.length) bumpDeep(t);
			let prevByKey = null;
			for (; i < nextRows.length; i++) {
				const nv = nextRows[i];
				if (nv !== null && typeof nv === "object") {
					const nk = keyFn(nv);
					let pv;
					if (nk !== void 0) {
						if (prevByKey === null) {
							prevByKey = /* @__PURE__ */ new Map();
							for (let j = 0; j < prevRows.length; j++) {
								const p = unwrapValue(prevRows[j]);
								if (p !== null && typeof p === "object") {
									const pk = keyFn(p);
									if (pk !== void 0 && !prevByKey.has(pk)) prevByKey.set(pk, p);
								}
							}
						}
						pv = prevByKey.get(nk);
					} else pv = unwrapValue(prevRows[i]);
					descend(pv, nv, keyFn, fam, proj);
				}
				if (nodes !== null) {
					const node = nodes[i];
					if (node !== void 0) {
						nodesHit++;
						notifyKeyDiff(node, i, old, incoming, false);
					}
				}
			}
		} else {
			const dlen = Math.min(prevRows.length, nextRows.length);
			const nlen = nextRows.length;
			let dkBumpedP = false;
			for (let i = 0; i < nlen; i++) {
				const nvP = nextRows[i];
				if (!shallow && i < dlen && nvP !== null && typeof nvP === "object") descend(unwrapValue(prevRows[i]), nvP, keyFn, fam, proj);
				if (t.dk !== null && !dkBumpedP && !(nvP !== null && typeof nvP === "object" ? targetsEqual(prevRows[i], nvP) : isEqual(prevRows[i], nvP))) {
					bumpDeep(t);
					dkBumpedP = true;
				}
				if (nodes !== null) {
					const node = nodes[i];
					if (node !== void 0) {
						nodesHit++;
						notifyKeyDiff(node, i, old, incoming, false);
					}
				}
			}
		}
		if (eager) {
			if (nodes !== null && nodesHit < t.nc) for (const key of Reflect.ownKeys(nodes)) {
				const idx = typeof key === "string" ? +key : NaN;
				if (!(idx >= 0 && idx < nextRows.length)) notifyKeyDiff(nodes[key], key, old, incoming, false);
			}
			notifyFoldTail(t, old, incoming);
		}
		return;
	} else {
		const nodes = eager ? t.n : null;
		let nodesHit = 0;
		let dkBumped = false;
		for (const k in incoming) {
			const nv = incoming[k];
			const ov = old[k];
			const isObj = nv !== null && typeof nv === "object";
			if (ov === nv && (!isObj || !ownedRaw.has(nv)) && (nodes === null || nodes[k] === void 0 || !hasAccessorFlag(nodes[k]))) {
				if (nodes !== null && nodes[k] !== void 0) nodesHit++;
				continue;
			}
			if (isObj && !shallow) descend(unwrapValue(prevView[k]), nv, keyFn, fam, proj);
			if (t.dk !== null && !dkBumped && !(isObj ? targetsEqual(ov, nv) : isEqual(ov, nv))) {
				bumpDeep(t);
				dkBumped = true;
			}
			if (nodes !== null) {
				const node = nodes[k];
				if (node !== void 0) {
					nodesHit++;
					notifyKeyValue(node, k, ov, nv, old, incoming);
				}
			}
		}
		const syms = Object.getOwnPropertySymbols(incoming);
		for (let i = 0; i < syms.length; i++) {
			const k = syms[i];
			const nv = incoming[k];
			if (!shallow && nv !== null && typeof nv === "object") descend(unwrapValue(prevView[k]), nv, keyFn, fam, proj);
			if (nodes !== null) {
				const node = nodes[k];
				if (node !== void 0) {
					nodesHit++;
					notifyKeyValue(node, k, old[k], nv, old, incoming);
				}
			}
		}
		if (eager) {
			if (nodes !== null && nodesHit < t.nc) {
				for (const key of Reflect.ownKeys(nodes)) if (!hasOwnP.call(incoming, key)) notifyKeyDiff(nodes[key], key, old, incoming, false);
			}
			notifyFoldTail(t, old, incoming);
		}
		return;
	}
}
var hasOwnP = Object.prototype.hasOwnProperty;
function descend(pv, nv, keyFn, fam, proj = false) {
	if (pv === null || typeof pv !== "object" || nv === null || typeof nv !== "object") return;
	const ct = (fam?.map ?? storeNextLookup).get(pv);
	if (ct === void 0) return;
	if (!isWrappable(nv)) return;
	if (rawValuesUsed && isRawValue(nv)) return;
	nv = unwrapValue(nv);
	if (Array.isArray(pv) !== Array.isArray(nv)) return;
	if (keyFn) {
		const pk = keyFn(pv);
		const nk = keyFn(nv);
		if (pk !== void 0 && nk !== void 0 && pk !== nk) return;
	}
	if (!proj && keyFn !== null && !ct.d) return;
	applyAdopt(ct, nv, keyFn, proj);
}
/**
* Store rewrite — projections (§7/§7b): a projection is a computed store.
* The derive runs inside a computed whose recompute merges its output into
* the projection's backing through the adoption channel (replace-mode root:
* entity changes merge in place, the root proxy is stable for life). Children
* wrap into the projection's own FAMILY (writes land here, never in a source
* family), and every family node carries the projection computed as its
* firewall — reads link the derive's status and lifecycle natively. The §6c
* status gate in the traps makes an uninitialized async derive's seed
* unobservable through every read surface.
*
* Mirrors the legacy runProjectionComputed shape (shadow runs for open
* loading windows, handleAsync landings, commit-through-setter) on next
* primitives; the generic draft write-traps are reused from the legacy
* module unchanged.
*/
/**
* Wrap a store proxy as a projection DRAFT: every operation carries the write
* override (the derive is the author — its ops must not hit the §6c firewall
* gate, even in a continuation after an `await`/`yield` where the sync write
* scope has closed).
*
* FAKE TARGET, not the store proxy itself (#3060): after a proxy trap
* returns, the engine runs spec invariant validation against the proxy's
* TARGET — [[OwnPropertyKeys]] after ownKeys, [[GetOwnProperty]] after
* set/getOwnPropertyDescriptor/defineProperty. With the store proxy as
* target those checks re-enter the store's traps OUTSIDE the override
* bracket (the trap's finally has already run), so `Object.keys(state)` in
* a derive continuation fired the firewall gate and re-threw the
* projection's own pending NotReadyError into the derive. A dummy of
* matching kind (array/object, same trick as the store's own TargetShape)
* keeps invariant validation away from the store entirely; the traps
* forward to the closed-over inner proxy inside the bracket.
*
* Save/restore projectionWriteActive, never hard-reset: the draft can be
* driven from inside an enclosing authoritative-write scope (next-store
* optimistic derives), and a hard `false` would clobber it mid-derive.
*/
function wrapDraft(inner, isActive, onDraftWrite) {
	return new Proxy(Array.isArray(inner) ? [] : {}, {
		get(_, prop) {
			let value;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				value = inner[prop];
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			if (prop === $TARGET) return value;
			return typeof value === "object" && value !== null ? wrapDraft(value, isActive, onDraftWrite) : value;
		},
		has(_, prop) {
			let value;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				value = prop in inner;
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			return value;
		},
		set(_, prop, value) {
			if (isActive && !isActive()) return true;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				inner[prop] = value;
				onDraftWrite?.();
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			return true;
		},
		deleteProperty(_, prop) {
			if (isActive && !isActive()) return true;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				delete inner[prop];
				onDraftWrite?.();
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			return true;
		},
		ownKeys() {
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				return Reflect.ownKeys(inner);
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
		},
		getOwnPropertyDescriptor(_, prop) {
			let d;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				d = Reflect.getOwnPropertyDescriptor(inner, prop);
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			if (d) d.configurable = true;
			return d;
		},
		defineProperty(_, prop, desc) {
			if (isActive && !isActive()) return true;
			const was = projectionWriteActive;
			setWriteOverride(true);
			setProjectionWriteActive(true);
			try {
				Reflect.defineProperty(inner, prop, desc);
				onDraftWrite?.();
			} finally {
				setWriteOverride(false);
				setProjectionWriteActive(was);
			}
			return true;
		}
	});
}
function createProjectionNextInternal(fn, seed, options) {
	const fam = {
		map: /* @__PURE__ */ new WeakMap(),
		node: null,
		shallow: !!options?.shallow
	};
	const store = wrapNext(seed, null, null, fam);
	if (fam.shallow) {
		store[$TARGET].s = true;
		markRawIngest(seed);
	}
	let nodeOptions;
	if (options?.seedLoadingValue) nodeOptions = { loadingValue: void 0 };
	if (options?.name) nodeOptions = {
		...nodeOptions,
		name: options.name
	};
	const node = computed(() => {
		if (!fam.node) fam.node = getOwner();
		runProjectionComputedNext(store, fn, options?.key === void 0 ? "id" : options.key);
	}, nodeOptions);
	node._config &= -33;
	fam.node = node;
	return {
		store,
		node
	};
}
function createProjectionNext(fn, seed, options) {
	return createProjectionNextInternal(fn, seed, options).store;
}
/** Derived writable store (legacy parity): a projection whose public setter
* masks the recompute for the tick (core R31 — the manual write wins over a
* same-flush dependency change). */
function createStoreDerivedNext(fn, seed, options) {
	const { store, node } = createProjectionNextInternal(fn, seed, options);
	return [store, (f) => {
		suppressComputedRecompute(node);
		storeSetterNext(store, f);
	}];
}
function runProjectionComputedNext(wrappedStore, fn, key, wrapCommit, onDraftWrite) {
	const owner = getOwner();
	let settled = false;
	let result;
	const shadow = owner._loading ? JSON.parse(JSON.stringify(wrappedStore[$TARGET][STORE_VALUE])) : null;
	storeSetterNext(wrapDraft(wrappedStore, () => !settled || owner._x?._inFlight === result, onDraftWrite), (s) => {
		result = fn(shadow ?? s);
		settled = true;
		const commit = (v) => {
			if (shadow && (v === void 0 || v === shadow)) v = JSON.parse(JSON.stringify(shadow));
			if (v === s || v === void 0) return;
			const write = () => storeSetterNext(wrappedStore, (st) => reconcileNextState(v, st, key, true), false);
			wrapCommit ? wrapCommit(write) : write();
		};
		const sync = handleAsync(owner, result, commit);
		if (!owner._loading) commit(sync);
	}, false);
	return owner;
}
/**
* Store rewrite — optimistic stores (§3/§7, RUL-3): no store-side layer, no
* backup snapshots. Nodes in an optimistic family are ARMED core signals
* (`_overrideValue` slot), so every user write rides the engine's
* optimisticWrite — per-transaction ownership, entanglement, reverts, and
* flash-at-flush are inherited, not reimplemented. Membership edits live on
* armed presence nodes (the §6 overlay), so structural optimism reverts with
* the same per-transaction granularity (FINDING-2's fix by construction).
*
* Derived form = an optimistic projection: the derive's recompute and its
* async commits run under projectionWriteActive (authoritative landings
* commit silently beneath any active overrides). The transitionBlocked
* store-half (#2951) is installed here for next-shaped targets, chaining the
* legacy/engine checks.
*/
var blockedInstalled = false;
function installNextBlockedHalf() {
	if (blockedInstalled) return;
	blockedInstalled = true;
	setOptHooks({
		notifyOptimisticWrites,
		optimisticView,
		applyTentative
	});
	setNextOptimisticViewResolver((t, raw) => optimisticView(t, raw));
	if (!GlobalQueue._clearOptimisticStores) GlobalQueue._clearOptimisticStores = (stores) => {
		stores.clear();
	};
	const chained = GlobalQueue._transitionBlocked;
	GlobalQueue._transitionBlocked = (transition) => {
		for (const store of transition._optimisticStores) {
			const t = store?.[$TARGET];
			const fw = t?.fam?.node;
			if (fw != null && fw._statusFlags & STATUS_PENDING && familyHasLiveOverrides(t.fam)) return true;
		}
		return chained(transition);
	};
}
function familyHasLiveOverrides(fam) {
	const overlaid = fam.overlaid;
	if (overlaid === void 0 || overlaid.size === 0) return false;
	for (const t of overlaid) {
		for (const bucket of [t.n, t.h]) {
			if (bucket === null) continue;
			for (const key of Reflect.ownKeys(bucket)) {
				const node = bucket[key];
				if (node._x?._overrideValue !== void 0 && node._x?._overrideValue !== NOT_PENDING) return true;
			}
		}
		if (t.k !== null && t.k._x?._overrideValue !== void 0 && t.k._x?._overrideValue !== NOT_PENDING) return true;
	}
	overlaid.clear();
	return false;
}
function createOptimisticStoreNext(first, second, options) {
	installOptimisticEngine();
	installNextBlockedHalf();
	const derived = typeof first === "function";
	if (!derived && options === void 0) options = second;
	const initialValue = derived ? second : first;
	const fam = {
		map: /* @__PURE__ */ new WeakMap(),
		node: null,
		shallow: !!options?.shallow,
		opt: true
	};
	const store = wrapNext(initialValue, null, null, fam);
	fam.px = store;
	if (fam.shallow) {
		store[$TARGET].s = true;
		markRawIngest(initialValue);
	}
	if (derived) {
		const fn = first;
		const consume = () => consumeOverridesNext(fam);
		const wrapCommit = (write) => {
			runAuthoritative(write);
			consume();
		};
		let nodeOptions;
		if (options?.seedLoadingValue) nodeOptions = { loadingValue: void 0 };
		if (options?.name) nodeOptions = {
			...nodeOptions,
			name: options.name
		};
		const node = computed(() => {
			runAuthoritative(() => runProjectionComputedNext(store, fn, options?.key === void 0 ? "id" : options.key, wrapCommit, consume));
		}, nodeOptions);
		node._config &= -33;
		fam.node = node;
	}
	return [store, (fn) => storeSetterNext(store, fn)];
}
/** Diff the draft against the current OPTIMISTIC VIEW (committed + active
* overrides — the same view the draft was seeded from) and emit engine writes
* for exactly the changed keys. Visible-view diffing keeps no-op writes from
* entangling lanes (RUL-10 / opt R38). */
function notifyOptimisticWrites(t, pb) {
	const fw = t.fam?.node;
	if (fw?._transition) globalQueue.initTransition(fw._transition);
	const old = t.v;
	const visible = (key, fallback) => {
		const node = t.n?.[key];
		return node !== void 0 && hasActiveOverride(node) ? unwrapOverride(node._x?._overrideValue) : fallback;
	};
	const visiblePresent = (key) => {
		const node = t.h?.[key];
		return node !== void 0 && hasActiveOverride(node) ? !!unwrapOverride(node._x?._overrideValue) : key in old;
	};
	let structural = false;
	const isArr = Array.isArray(pb);
	for (const key of Reflect.ownKeys(pb)) {
		if (isArr && key === "length") continue;
		const nv = unwrapValue(pb[key]);
		if (!visiblePresent(key)) {
			setSignal(getNode(t, key, old[key]), () => nv);
			setSignal(getHasNode(t, key, key in old), true);
			structural = true;
		} else {
			const ov = visible(key, old[key]);
			if (!isEqual(ov, nv) && !targetsEqual(ov, nv)) {
				setSignal(getNode(t, key, ov), () => nv);
				if (isArr) structural = true;
			}
		}
	}
	for (const key of Reflect.ownKeys(old)) {
		if (isArr && key === "length") continue;
		if (key in pb || !visiblePresent(key)) continue;
		setSignal(getNode(t, key, old[key]), () => void 0);
		setSignal(getHasNode(t, key, true), false);
		structural = true;
	}
	if (isArr) {
		const oldLen = visible("length", old.length);
		if (oldLen !== pb.length) {
			setSignal(getNode(t, "length", oldLen), () => pb.length);
			structural = true;
		}
	}
	if (structural) setSignal(getKeySetNode(t), (v) => v + 1);
	bumpDeep(t);
	t.pb = null;
	(t.fam.overlaid ??= /* @__PURE__ */ new Set()).add(t);
	GlobalQueue._trackOptimisticStore?.(t.fam.px ?? t.px);
}
/**
* Landing consumption (RUL-2): fresh authoritative data supersedes every
* tentative override in the family. Mirrors legacy clearProjectionOverride —
* drop the override, clear lane/ownership, notify subscribers whose visible
* value changes (reversion effects go to regular queues via the projection
* write posture the caller holds).
*/
function consumeOverridesNext(fam) {
	const overlaid = fam.overlaid;
	if (overlaid === void 0 || overlaid.size === 0) return;
	runAuthoritative(() => {
		for (const t of overlaid) {
			const drop = (node, committed) => {
				if (!hasActiveOverride(node)) return;
				const prev = unwrapOverride(node._x?._overrideValue);
				ext(node)._overrideValue = NOT_PENDING;
				node._config |= CONFIG_OPTIMISTIC;
				const nx = node._x;
				if (nx) {
					nx._overrideOwner = null;
					nx._optimisticLane = void 0;
				}
				node._pendingValue = NOT_PENDING;
				node._value = committed;
				if (!node._equals || !node._equals(prev, committed)) {
					insertSubs(node, true);
					schedule();
				}
			};
			const isArr = Array.isArray(t.v);
			const has = t.h;
			let structuralKeys = null;
			if (has !== null) {
				for (const key of Reflect.ownKeys(has)) if (hasActiveOverride(has[key])) (structuralKeys ??= /* @__PURE__ */ new Set()).add(key);
			}
			const nodes = t.n;
			if (nodes !== null) for (const key of Reflect.ownKeys(nodes)) {
				if (!(structuralKeys?.has(key) || !(key in t.v) || isArr && key === "length")) continue;
				drop(nodes[key], isArr && key === "length" ? t.v.length : t.v[key]);
			}
			if (has !== null) for (const key of Reflect.ownKeys(has)) drop(has[key], key in t.v);
			if (t.k !== null && hasActiveOverride(t.k)) {
				ext(t.k)._overrideValue = NOT_PENDING;
				t.k._config |= CONFIG_OPTIMISTIC;
				const kx = t.k._x;
				if (kx) {
					kx._overrideOwner = null;
					kx._optimisticLane = void 0;
				}
				insertSubs(t.k, true);
				schedule();
			}
		}
		overlaid.clear();
	});
}
/** Optimistic-view composition for snapshot/deep (O1: snapshot is the CURRENT
* view, lane values included; a fresh copy per call during pending windows —
* RUL-12). Returns `src` untouched when no override is active on `t`. */
function optimisticView(t, src) {
	if (t.fam?.opt !== true) return src;
	let out = null;
	const ensure = () => out ??= Array.isArray(src) ? [...src] : { ...src };
	const nodes = t.n;
	if (nodes !== null) for (const key of Reflect.ownKeys(nodes)) {
		const node = nodes[key];
		if (!hasActiveOverride(node)) continue;
		const ov = unwrapOverride(node._x?._overrideValue);
		if (key === "length" && Array.isArray(src)) {
			if (src.length !== ov) ensure().length = ov;
		} else if (!isEqual(src[key], ov)) ensure()[key] = ov;
	}
	const has = t.h;
	if (has !== null) for (const key of Reflect.ownKeys(has)) {
		const node = has[key];
		if (!hasActiveOverride(node)) continue;
		if (!!!unwrapOverride(node._x?._overrideValue) && key in (out ?? src)) delete ensure()[key];
	}
	return out ?? src;
}
function applyTentative(t, incoming, keyFn) {
	const view = optimisticView(t, t.pb ?? t.v);
	const map = t.fam.map;
	const isArr = Array.isArray(incoming);
	if (Array.isArray(view) !== isArr) return;
	const pairs = [];
	const pbLike = isArr ? [...incoming] : shallowWithSymbols(incoming);
	const match = (pv, nv) => {
		if (!isWrappable(pv) || !isWrappable(nv)) return null;
		if (rawValuesUsed && (isRawValue(pv) || isRawValue(nv))) return null;
		if (Array.isArray(pv) !== Array.isArray(nv)) return null;
		if (keyFn) {
			const pk = keyFn(pv);
			const nk = keyFn(nv);
			if (pk !== void 0 && nk !== void 0 && pk !== nk) return null;
		}
		return map.get(unwrapValue(pv)) ?? null;
	};
	if (isArr) {
		const viewRows = view;
		let viewByKey = null;
		for (let i = 0; i < incoming.length; i++) {
			const nv = incoming[i];
			if (!isWrappable(nv)) continue;
			let pv;
			if (keyFn) {
				const nk = keyFn(nv);
				if (nk !== void 0) {
					if (viewByKey === null) {
						viewByKey = /* @__PURE__ */ new Map();
						for (let j = 0; j < viewRows.length; j++) {
							const p = unwrapValue(viewRows[j]);
							if (isWrappable(p)) {
								const pk = keyFn(p);
								if (pk !== void 0 && !viewByKey.has(pk)) viewByKey.set(pk, p);
							}
						}
					}
					pv = viewByKey.get(nk);
				} else pv = unwrapValue(viewRows[i]);
			} else pv = unwrapValue(viewRows[i]);
			const ct = match(pv, nv);
			if (ct !== null) {
				pbLike[i] = unwrapValue(pv);
				pairs.push([ct, nv]);
			}
		}
	} else for (const k of Reflect.ownKeys(incoming)) {
		const pv = unwrapValue(view[k]);
		const nv = incoming[k];
		const ct = match(pv, nv);
		if (ct !== null) {
			pbLike[k] = pv;
			pairs.push([ct, nv]);
		}
	}
	const priorPB = t.pb;
	t.pb = null;
	notifyOptimisticWrites(t, pbLike);
	t.pb = priorPB;
	for (let i = 0; i < pairs.length; i++) applyTentative(pairs[i][0], unwrapValue(pairs[i][1]), keyFn);
}
function shallowWithSymbols(src) {
	const out = {};
	for (const k of Reflect.ownKeys(src)) out[k] = src[k];
	return out;
}
var DELETE = Symbol("STORE_PATH_DELETE");
function isPrototypePollutionKey(part) {
	return part === "__proto__" || part === "constructor" || part === "prototype";
}
function updatePath(current, args, i = 0) {
	let part, prev = current;
	if (i < args.length - 1) {
		part = args[i];
		const partType = typeof part;
		const isArray = Array.isArray(current);
		if (partType === "string" && isPrototypePollutionKey(part)) return;
		if (Array.isArray(part)) {
			for (let j = 0; j < part.length; j++) {
				args[i] = part[j];
				updatePath(current, args, i);
			}
			args[i] = part;
			return;
		} else if (isArray && partType === "function") {
			for (let j = 0; j < current.length; j++) if (part(current[j], j)) {
				args[i] = j;
				updatePath(current, args, i);
			}
			args[i] = part;
			return;
		} else if (isArray && partType === "object") {
			const { from = 0, to = current.length - 1, by = 1 } = part;
			for (let j = from; j <= to; j += by) {
				args[i] = j;
				updatePath(current, args, i);
			}
			args[i] = part;
			return;
		} else if (i < args.length - 2) {
			updatePath(current[part], args, i + 1);
			return;
		}
		prev = current[part];
	}
	let value = args[args.length - 1];
	if (typeof value === "function") {
		value = value(prev);
		if (value === prev) return;
	}
	if (part === void 0 && value == void 0) return;
	if (value === DELETE) delete current[part];
	else if (part === void 0 || isWrappable(prev) && isWrappable(value) && !Array.isArray(value)) {
		const target = part !== void 0 ? current[part] : current;
		const keys = ownEnumerableKeys(value);
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			if (typeof key === "string" && isPrototypePollutionKey(key)) continue;
			const desc = Object.getOwnPropertyDescriptor(value, key);
			if (desc.get || desc.set) Object.defineProperty(target, key, desc);
			else target[key] = desc.value;
		}
	} else current[part] = value;
}
/**
* Path-based setter helper for `createStore`. Call `storePath(...path, value)`
* to produce a draft-mutating function suitable for passing to `setStore`.
*
* The canonical setter form in Solid 2.0 is the draft-mutating callback
* (`setStore(s => { s.user.name = "Ada"; })`). `storePath` is a backwards-
* compatibility helper for users porting from Solid 1.x's
* `setStore("user", "name", "Ada")` style — it's optional and you can mix the
* two styles freely.
*
* Path parts can be:
* - a single key — `"user"`, `0`
* - an array of keys — `[0, 1, 2]`
* - a range over an array — `{ from?, to?, by? }`
* - a filter `(item, index) => boolean` for arrays
*
* The final argument is the new value or an updater `(prev) => next`. Use
* `storePath.DELETE` to remove a property.
*
* @example
* ```ts
* const [state, setState] = createStore({ user: { name: "Ada" }, todos: [] });
*
* setState(storePath("user", "name", "Grace"));
* setState(storePath("todos", t => !t.done, "done", true)); // mark all undone as done
* setState(storePath("user", "nickname", storePath.DELETE));
* ```
*/
var storePath = /* @__PURE__ */ Object.assign(function storePath(...args) {
	return (state) => {
		updatePath(state, args);
	};
}, { DELETE });
function trueFn() {
	return true;
}
var propTraps = {
	get(_, property, receiver) {
		if (property === $PROXY) return receiver;
		return _.get(property);
	},
	has(_, property) {
		if (property === $PROXY) return true;
		return _.has(property);
	},
	set: trueFn,
	deleteProperty: trueFn,
	getOwnPropertyDescriptor(_, property) {
		return {
			configurable: true,
			enumerable: true,
			get() {
				return _.get(property);
			},
			set: trueFn,
			deleteProperty: trueFn
		};
	},
	ownKeys(_) {
		return _.keys();
	}
};
function resolveSource(s) {
	return !(s = typeof s === "function" ? s() : s) ? {} : s;
}
var $SOURCES = Symbol("MERGE_SOURCE");
/**
* Merges multiple props-like objects into a single proxy that *preserves
* reactivity*. Reads are forwarded to the right-most source that defines the
* property, so later sources override earlier ones (like `Object.assign`).
*
* Function arguments are treated as memo-backed sources — useful for passing
* derived defaults whose computation should track reactively.
*
* Use this in component bodies to merge defaults / overrides without losing
* Solid's per-property tracking.
*
* @example
* ```tsx
* function Button(_props: { label: string; type?: string; disabled?: boolean }) {
*   const props = merge({ type: "button", disabled: false }, _props);
*
*   return <button type={props.type} disabled={props.disabled}>{props.label}</button>;
* }
* ```
*/
function merge(...sources) {
	if (sources.length === 1 && typeof sources[0] !== "function") return sources[0];
	let proxy = false;
	const flattened = [];
	for (let i = 0; i < sources.length; i++) {
		const s = sources[i];
		proxy = proxy || !!s && $PROXY in s;
		const childSources = !!s && s[$SOURCES];
		if (childSources) for (let i = 0; i < childSources.length; i++) flattened.push(childSources[i]);
		else flattened.push(typeof s === "function" ? (proxy = true, createMemo$1(s)) : s);
	}
	if (SUPPORTS_PROXY && proxy) return new Proxy({
		get(property) {
			if (property === $SOURCES) return flattened;
			for (let i = flattened.length - 1; i >= 0; i--) {
				const s = resolveSource(flattened[i]);
				if (property in s) return s[property];
			}
		},
		has(property) {
			for (let i = flattened.length - 1; i >= 0; i--) if (property in resolveSource(flattened[i])) return true;
			return false;
		},
		keys() {
			const keys = /* @__PURE__ */ new Set();
			for (let i = 0; i < flattened.length; i++) {
				const sourceKeys = ownEnumerableKeys(resolveSource(flattened[i]));
				for (let j = 0; j < sourceKeys.length; j++) keys.add(sourceKeys[j]);
			}
			return [...keys];
		}
	}, propTraps);
	const defined = Object.create(null);
	let nonTargetKey = false;
	let lastIndex = flattened.length - 1;
	for (let i = lastIndex; i >= 0; i--) {
		const source = flattened[i];
		if (!source) {
			i === lastIndex && lastIndex--;
			continue;
		}
		const sourceKeys = Object.getOwnPropertyNames(source);
		for (let j = sourceKeys.length - 1; j >= 0; j--) {
			const key = sourceKeys[j];
			if (key === "__proto__" || key === "constructor") continue;
			if (!defined[key]) {
				nonTargetKey = nonTargetKey || i !== lastIndex;
				const desc = Object.getOwnPropertyDescriptor(source, key);
				defined[key] = desc.get ? {
					enumerable: true,
					configurable: true,
					get: desc.get.bind(source)
				} : desc;
			}
		}
	}
	if (!nonTargetKey) return flattened[lastIndex];
	const target = {};
	const definedKeys = Object.keys(defined);
	for (let i = definedKeys.length - 1; i >= 0; i--) {
		const key = definedKeys[i], desc = defined[key];
		if (desc.get) Object.defineProperty(target, key, desc);
		else target[key] = desc.value;
	}
	target[$SOURCES] = flattened;
	return target;
}
/**
* Returns a reactive proxy of `props` with the listed keys hidden. Tracking
* on the remaining keys is preserved.
*
* Use it to forward "rest" props to a child element while pulling out the
* keys your component handles itself — the equivalent of `splitProps(p, ["a","b"])[1]`.
*
* @example
* ```tsx
* function Input(props: { label: string; value: string; onInput: (v: string) => void } & JSX.HTMLAttributes<HTMLInputElement>) {
*   const rest = omit(props, "label", "value", "onInput");
*
*   return (
*     <label>
*       {props.label}
*       <input
*         {...rest}
*         value={props.value}
*         onInput={e => props.onInput(e.currentTarget.value)}
*       />
*     </label>
*   );
* }
* ```
*/
function omit(props, ...keys) {
	if (SUPPORTS_PROXY && $PROXY in props) return new Proxy({
		get(property) {
			return property === $SOURCES || keys.includes(property) ? void 0 : props[property];
		},
		has(property) {
			return property !== $SOURCES && !keys.includes(property) && property in props;
		},
		keys() {
			return ownEnumerableKeys(props).filter((k) => !keys.includes(k));
		}
	}, propTraps);
	const result = {};
	const propNames = Object.getOwnPropertyNames(props);
	const blocked = keys.length > 4 && propNames.length > keys.length ? new Set(keys) : void 0;
	for (const propName of propNames) if (blocked ? !blocked.has(propName) : !keys.includes(propName)) {
		const desc = Object.getOwnPropertyDescriptor(props, propName);
		!desc.get && !desc.set && desc.enumerable && desc.writable && desc.configurable ? result[propName] = desc.value : Object.defineProperty(result, propName, desc);
	}
	return result;
}
function createStore$1(first, second, third) {
	if (typeof first === "function") return createStoreDerivedNext(first, second, third);
	return createStoreNext(first, !!second?.shallow);
}
function reconcile(value, key = "id") {
	return (state) => reconcileNextState(value, state, key);
}
function snapshot(value) {
	return snapshotNext(value);
}
function deep(value) {
	return deepNext(value);
}
function mapArray(list, map, options) {
	const keyFn = typeof options?.keyed === "function" ? options.keyed : void 0;
	const indexes = map.length > 1;
	const wrappedMap = options?.name ? (...args) => {
		setStrictRead(options.name);
		try {
			return map(...args);
		} finally {
			setStrictRead(false);
		}
	} : map;
	const data = {
		_owner: createOwner(),
		_len: 0,
		_list: list,
		_items: [],
		_map: wrappedMap,
		_mappings: [],
		_nodes: [],
		_key: keyFn,
		_rows: keyFn || options?.keyed === false ? [] : void 0,
		_indexes: indexes && options?.keyed !== false ? [] : void 0,
		_byIndex: options?.keyed === false,
		_fallback: options?.fallback
	};
	const node = computed(updateKeyedMap.bind(data));
	data._owner._parentComputed = node;
	node._config &= -33;
	return accessor(node);
}
var pureOptions = { ownedWrite: true };
function updateKeyedMap() {
	const newItems = this._list() || [], newLen = newItems.length;
	newItems[$TRACK];
	runWithOwner(this._owner, () => {
		let i, j, rows, indexes, mapper = this._rows ? this._byIndex ? () => {
			rows[j] = signal(newItems[j], pureOptions);
			return this._map(accessor(rows[j]), j);
		} : () => {
			rows[j] = signal(newItems[j], pureOptions);
			indexes && (indexes[j] = signal(j, pureOptions));
			return this._map(accessor(rows[j]), indexes ? accessor(indexes[j]) : void 0);
		} : this._indexes ? () => {
			const item = newItems[j];
			indexes[j] = signal(j, pureOptions);
			return this._map(item, accessor(indexes[j]));
		} : () => {
			const item = newItems[j];
			return this._map(item);
		};
		if (newLen === 0) {
			if (this._len !== 0) {
				this._owner.dispose(false);
				this._nodes = [];
				this._items = [];
				this._mappings = [];
				this._len = 0;
				this._rows && (this._rows = []);
				this._indexes && (this._indexes = []);
			}
			if (this._fallback && !this._mappings[0]) {
				this._nodes[0]?.dispose();
				this._mappings[0] = runWithOwner(this._nodes[0] = createOwner(), this._fallback);
			}
		} else if (this._len === 0) {
			const mappings = new Array(newLen);
			const nodes = new Array(newLen);
			rows = this._rows && new Array(newLen);
			indexes = this._indexes && new Array(newLen);
			try {
				for (j = 0; j < newLen; j++) mappings[j] = runWithOwner(nodes[j] = createOwner(), mapper);
			} catch (err) {
				for (i = 0; i <= j; i++) nodes[i]?.dispose();
				throw err;
			}
			if (this._nodes[0]) this._nodes[0].dispose();
			this._mappings = mappings;
			this._nodes = nodes;
			rows && (this._rows = rows);
			indexes && (this._indexes = indexes);
			this._items = newItems.slice(0);
			this._len = newLen;
		} else {
			let start, end, newEnd, item, key, newIndices, newIndicesNext, removed, created;
			for (start = 0, end = Math.min(this._len, newLen); start < end && (this._items[start] === newItems[start] || this._rows && compare(this._key, this._items[start], newItems[start])); start++) if (this._rows) setSignal(this._rows[start], newItems[start]);
			for (end = this._len - 1, newEnd = newLen - 1; end >= start && newEnd >= start && (this._items[end] === newItems[newEnd] || this._rows && compare(this._key, this._items[end], newItems[newEnd])); end--, newEnd--);
			if (start === newLen && this._len === newLen) {
				this._items = newItems.slice(0);
				return;
			}
			const dif = newLen - this._len;
			const temp = new Array(newLen);
			const tempNodes = new Array(newLen);
			rows = this._rows ? new Array(newLen) : void 0;
			indexes = this._indexes ? new Array(newLen) : void 0;
			newIndices = /* @__PURE__ */ new Map();
			newIndicesNext = new Array(newEnd + 1);
			for (j = newEnd; j >= start; j--) {
				item = newItems[j];
				key = this._key ? this._key(item) : item;
				i = newIndices.get(key);
				newIndicesNext[j] = i === void 0 ? -1 : i;
				newIndices.set(key, j);
			}
			for (i = start; i <= end; i++) {
				item = this._items[i];
				key = this._key ? this._key(item) : item;
				j = newIndices.get(key);
				if (j !== void 0 && j !== -1) {
					temp[j] = this._mappings[i];
					tempNodes[j] = this._nodes[i];
					rows && (rows[j] = this._rows[i]);
					indexes && (indexes[j] = this._indexes[i]);
					j = newIndicesNext[j];
					newIndices.set(key, j);
				} else (removed ??= []).push(this._nodes[i]);
			}
			try {
				for (j = start; j <= newEnd; j++) {
					if (tempNodes[j] !== void 0) continue;
					(created ??= []).push(tempNodes[j] = createOwner());
					temp[j] = runWithOwner(tempNodes[j], mapper);
				}
			} catch (err) {
				if (created) for (i = 0; i < created.length; i++) created[i].dispose();
				throw err;
			}
			for (i = 0; i < start; i++) {
				temp[i] = this._mappings[i];
				tempNodes[i] = this._nodes[i];
				rows && (rows[i] = this._rows[i]);
				indexes && (indexes[i] = this._indexes[i]);
			}
			for (j = start; j <= newEnd; j++) {
				if (rows) setSignal(rows[j], newItems[j]);
				if (indexes) setSignal(indexes[j], j);
			}
			for (j = newEnd + 1; j < newLen; j++) {
				temp[j] = this._mappings[j - dif];
				tempNodes[j] = this._nodes[j - dif];
				if (rows) {
					rows[j] = this._rows[j - dif];
					setSignal(rows[j], newItems[j]);
				}
				if (indexes) {
					indexes[j] = this._indexes[j - dif];
					if (dif !== 0) setSignal(indexes[j], j);
				}
			}
			this._mappings = temp;
			this._nodes = tempNodes;
			rows && (this._rows = rows);
			indexes && (this._indexes = indexes);
			this._len = newLen;
			this._items = newItems.slice(0);
			if (removed) for (i = 0; i < removed.length; i++) removed[i].dispose();
		}
	});
	return this._mappings;
}
/**
* Reactively renders a callback `count` times, reusing previously-rendered
* entries when only the count changes. Underlying helper for `<Repeat>`.
*
* - `options.from` — start index (default `0`); useful for offset/windowed
*   rendering.
* - `options.fallback` — accessor returning a value to show when count is `0`.
*
* @example
* ```ts
* const view = repeat(count, i => `Item ${i}`, { fallback: () => "empty" });
* ```
*
* @description https://docs.solidjs.com/reference/reactive-utilities/repeat
*/
function repeat(count, map, options) {
	const wrappedMap = options?.name ? (i) => {
		setStrictRead(options.name);
		try {
			return map(i);
		} finally {
			setStrictRead(false);
		}
	} : map;
	const data = {
		_owner: createOwner(),
		_len: 0,
		_offset: 0,
		_count: count,
		_map: wrappedMap,
		_nodes: [],
		_mappings: [],
		_from: options?.from,
		_fallback: options?.fallback
	};
	const node = computed(updateRepeat.bind(data));
	data._owner._parentComputed = node;
	node._config &= -33;
	return accessor(node);
}
function updateRepeat() {
	const newLen = this._count();
	const from = this._from?.() || 0;
	runWithOwner(this._owner, () => {
		if (newLen === 0) {
			if (this._len !== 0) {
				this._owner.dispose(false);
				this._nodes = [];
				this._mappings = [];
				this._len = 0;
				this._offset = 0;
			}
			if (this._fallback && !this._mappings[0]) {
				this._nodes[0]?.dispose();
				this._mappings[0] = runWithOwner(this._nodes[0] = createOwner(), this._fallback);
			}
			return;
		}
		const to = from + newLen;
		const prevTo = this._offset + this._len;
		const keepStart = Math.max(from, this._offset);
		const keepEnd = Math.min(to, prevTo);
		const mappings = new Array(newLen);
		const nodes = new Array(newLen);
		for (let i = keepStart; i < keepEnd; i++) {
			nodes[i - from] = this._nodes[i - this._offset];
			mappings[i - from] = this._mappings[i - this._offset];
		}
		try {
			for (let i = from; i < to; i++) {
				if (i >= keepStart && i < keepEnd) continue;
				mappings[i - from] = runWithOwner(nodes[i - from] = createOwner(), () => this._map(i));
			}
		} catch (err) {
			for (let i = from; i < to; i++) if ((i < keepStart || i >= keepEnd) && nodes[i - from]) nodes[i - from].dispose();
			throw err;
		}
		if (this._len === 0) this._nodes[0]?.dispose();
		else for (let i = this._offset; i < prevTo; i++) if (i < from || i >= to) this._nodes[i - this._offset].dispose();
		this._mappings = mappings;
		this._nodes = nodes;
		this._offset = from;
		this._len = newLen;
	});
	return this._mappings;
}
function compare(key, a, b) {
	return key ? key(a) === key(b) : true;
}
function boundaryComputed(fn, propagationMask) {
	const node = computed(fn, { lazy: true });
	ext(node)._notifyStatus = (status, error) => {
		const flags = status !== void 0 ? status : node._statusFlags;
		const actualError = error !== void 0 ? error : node._x?._error;
		node._statusFlags &= ~node._propagationMask;
		const handled = node._queue.notify(node, 3, flags, actualError);
		const foreign = flags & ~node._propagationMask & 3;
		if (foreign) {
			node._statusFlags &= ~foreign;
			if (node._x?._error === actualError && !(node._statusFlags & 3)) {
				if (node._x !== null) node._x._error = void 0;
			}
		}
		if (!handled && flags & STATUS_ERROR) {
			haltReactivity(unwrapStatusError(actualError));
			throw actualError;
		}
	};
	node._propagationMask = propagationMask;
	node._config &= -33;
	recompute(node, true);
	return node;
}
function createBoundChildren(owner, fn, queue, mask) {
	const parentQueue = owner._queue;
	parentQueue.addChild(owner._queue = queue);
	cleanup(() => parentQueue.removeChild(owner._queue));
	return runWithOwner(owner, () => {
		const c = computed(fn);
		return boundaryComputed(() => flatten(read(c)), mask);
	});
}
var ON_INIT = Symbol();
var RevealControllerContext = /* @__PURE__ */ createContext$1(null);
var _revealUsed = false;
var FALSE_ACCESSOR = () => false;
var SEQUENTIAL_ACCESSOR = () => "sequential";
function isRevealController(slot) {
	return slot instanceof RevealController;
}
function isSlotReady(slot) {
	return isRevealController(slot) ? slot._isReady() : slot._sources.size === 0 && !slot._pending;
}
function isSlotMinimallyReady(slot) {
	return isRevealController(slot) ? slot._isMinimallyReady() : isSlotReady(slot);
}
function setSlotState(slot, controller, disabled, collapsed) {
	setSignal(slot._disabled, disabled);
	setSignal(slot._collapsed, collapsed);
	if (isRevealController(slot)) {
		if (!disabled && slot._parentController === controller) slot._parentController = void 0;
		return slot._evaluate(disabled, collapsed);
	}
	if (!disabled && slot._revealController === controller && slot._initialized) slot._revealController = void 0;
}
var RevealController = class {
	_orderAccessor;
	_collapsedAccessor;
	_slots = [];
	_parentController;
	_disabled = signal(false, {
		ownedWrite: true,
		_noSnapshot: true
	});
	_collapsed = signal(false, {
		ownedWrite: true,
		_noSnapshot: true
	});
	_ready = true;
	_minimallyReady = true;
	_evaluating = false;
	constructor(order, collapsed) {
		this._orderAccessor = order;
		this._collapsedAccessor = collapsed;
	}
	_forEachOwnedSlot(fn) {
		for (let i = 0; i < this._slots.length; i++) {
			const slot = this._slots[i];
			if ((isRevealController(slot) ? slot._parentController : slot._revealController) !== this) continue;
			if (fn(slot) === false) return false;
		}
		return true;
	}
	_isReady() {
		return this._forEachOwnedSlot(isSlotReady);
	}
	/**
	* "Minimally ready" = this group has something visible to show under its own policy.
	* Used by an enclosing `together` group to decide when it can release.
	* - `together`: every direct slot is minimally ready.
	* - `sequential`: the first owned slot is minimally ready (frontier can advance).
	* - `natural`: any owned slot is minimally ready.
	*/
	_isMinimallyReady() {
		const order = untrack(this._orderAccessor);
		if (order === "together") return this._forEachOwnedSlot(isSlotMinimallyReady);
		if (order === "natural") {
			let hasSlot = false;
			let anyReady = false;
			this._forEachOwnedSlot((slot) => {
				hasSlot = true;
				if (isSlotMinimallyReady(slot)) {
					anyReady = true;
					return false;
				}
			});
			return !hasSlot || anyReady;
		}
		let firstReady = true;
		this._forEachOwnedSlot((slot) => {
			firstReady = isSlotMinimallyReady(slot);
			return false;
		});
		return firstReady;
	}
	_register(slot) {
		if (this._slots.includes(slot)) return;
		this._slots.push(slot);
		const order = untrack(this._orderAccessor);
		setSignal(slot._disabled, true), setSignal(slot._collapsed, order === "sequential" ? !!untrack(this._collapsedAccessor) : false);
		untrack(() => this._evaluate());
	}
	_unregister(slot) {
		const index = this._slots.indexOf(slot);
		if (index >= 0) this._slots.splice(index, 1);
		untrack(() => this._evaluate());
	}
	_evaluate(disabledOverride, collapsedOverride) {
		if (this._evaluating) return;
		this._evaluating = true;
		const wasReady = this._ready;
		const wasMinReady = this._minimallyReady;
		try {
			const disabled = disabledOverride ?? read(this._disabled), order = untrack(this._orderAccessor), collapseTail = order === "sequential" && !!untrack(this._collapsedAccessor), collapsed = collapsedOverride ?? collapseTail;
			if (disabled) this._forEachOwnedSlot((slot) => setSlotState(slot, this, true, collapsed));
			else if (order === "natural") this._forEachOwnedSlot((slot) => {
				if (isRevealController(slot)) {
					setSignal(slot._collapsed, false);
					setSignal(slot._disabled, false);
					slot._evaluate(false, false);
				} else setSlotState(slot, this, !isSlotReady(slot), false);
			});
			else if (order === "together") {
				const minReady = this._forEachOwnedSlot(isSlotMinimallyReady);
				this._forEachOwnedSlot((slot) => setSlotState(slot, this, !minReady, false));
			} else {
				let pendingSeen = false;
				this._forEachOwnedSlot((slot) => {
					if (pendingSeen) return setSlotState(slot, this, true, collapseTail);
					if (isSlotReady(slot)) return setSlotState(slot, this, false, false);
					pendingSeen = true;
					if (isRevealController(slot)) {
						setSignal(slot._collapsed, false);
						setSignal(slot._disabled, false);
						slot._evaluate(false, false);
					} else setSlotState(slot, this, true, false);
				});
			}
		} finally {
			this._ready = this._isReady();
			this._minimallyReady = this._isMinimallyReady();
			this._evaluating = false;
		}
		if (this._parentController && (wasReady !== this._ready || wasMinReady !== this._minimallyReady)) this._parentController._evaluate();
	}
};
var CollectionQueue = class extends Queue {
	_collectionType;
	_sources = /* @__PURE__ */ new Set();
	_tree;
	_pending = true;
	_disabled = signal(false, {
		ownedWrite: true,
		_noSnapshot: true
	});
	_error;
	_collapsed = signal(false, {
		ownedWrite: true,
		_noSnapshot: true
	});
	_revealController;
	_initialized = false;
	_onFn;
	_prevOn = ON_INIT;
	constructor(type) {
		super();
		this._collectionType = type;
	}
	run(type) {
		if (!type || read(this._disabled) && (!_revealUsed || read(this._collapsed))) return;
		return super.run(type);
	}
	notify(node, type, flags, error) {
		if (!(type & this._collectionType)) return super.notify(node, type, flags, error);
		if (this._initialized && this._onFn) {
			const currentOn = untrack(() => {
				try {
					return this._onFn();
				} catch {
					return ON_INIT;
				}
			});
			if (currentOn !== this._prevOn) {
				this._prevOn = currentOn;
				this._initialized = false;
				this._sources.clear();
			}
		}
		if (this._collectionType & STATUS_PENDING && this._initialized) return super.notify(node, type, flags, error);
		if (flags & this._collectionType) {
			this._pending = true;
			const source = error?.source || node._x?._error?.source;
			if (source) {
				const wasEmpty = this._sources.size === 0;
				this._sources.add(source);
				if (wasEmpty) setSignal(this._disabled, true);
				if (this._collectionType & STATUS_ERROR) setSignal(this._error, unwrapStatusError(source._x?._error));
			}
		}
		type &= ~this._collectionType;
		return type ? super.notify(node, type, flags, error) : true;
	}
	_checkSources() {
		for (const source of this._sources) if (source._flags & REACTIVE_DISPOSED || !source._x?._affectsCount && !(source._statusFlags & this._collectionType) && !(this._collectionType & STATUS_ERROR && source._statusFlags & STATUS_PENDING)) this._sources.delete(source);
		if (!this._sources.size) {
			if (this._collectionType & STATUS_PENDING && this._pending && !this._initialized && this._tree) this._pending = !!(this._tree._statusFlags & this._collectionType);
			else this._pending = false;
			if (!this._pending) {
				setSignal(this._disabled, false);
				if (this._onFn) try {
					this._prevOn = untrack(() => this._onFn());
				} catch {}
			}
		}
		if (_revealUsed) this._revealController?._evaluate();
	}
};
function createCollectionBoundary(type, fn, fallback, onFn) {
	if (!getOwner()) {
		const message = "[NO_OWNER_BOUNDARY] Boundaries created outside a reactive context will never be disposed.";
		emitDiagnostic({
			code: "NO_OWNER_BOUNDARY",
			kind: "lifecycle",
			severity: "warn",
			message,
			data: { boundaryType: type === STATUS_PENDING ? "loading" : "error" }
		});
		console.warn(message);
	}
	const owner = createOwner();
	if (_revealUsed) setContext(RevealControllerContext, null, owner);
	const queue = new CollectionQueue(type);
	if (type === STATUS_ERROR) queue._error = signal(void 0, {
		ownedWrite: true,
		_noSnapshot: true
	});
	if (onFn) queue._onFn = onFn;
	const tree = queue._tree = createBoundChildren(owner, fn, queue, type);
	untrack(() => {
		let pending = false;
		try {
			read(tree);
		} catch (e) {
			if (e instanceof NotReadyError) pending = true;
			else throw e;
		}
		queue._pending = pending || !!(tree._statusFlags & type) || tree._x?._error instanceof NotReadyError;
	});
	const controller = _revealUsed && type === STATUS_PENDING ? getContext(RevealControllerContext) : null;
	if (controller) {
		queue._revealController = controller;
		controller._register(queue);
		cleanup(() => controller._unregister(queue));
	}
	return accessor(computed(() => {
		if (!read(queue._disabled)) {
			const resolved = read(tree);
			if (!untrack(() => read(queue._disabled))) return queue._initialized = true, resolved;
		}
		if (_revealUsed && read(queue._collapsed)) return void 0;
		return fallback(queue);
	}, { _noSnapshot: true }));
}
/**
* Lower-level primitive that backs the `<Loading>` flow control. Catches
* pending async reads inside `fn` and renders `fallback` until they settle.
*
* App code should use `<Loading fallback={...}>` instead — reach for this only
* when authoring custom boundary components.
*
* @param fn the tracked subtree
* @param fallback the fallback shown while async reads in `fn` are unresolved
* @param options `on` — accessor whose value scopes the boundary; when set,
*   transitions caused by writes to other reactive sources are *not* caught
*
* @example
* ```tsx
* // Custom boundary component built on top of the primitive.
* function MyLoading(props: { fallback: JSX.Element; children: JSX.Element }) {
*   return createLoadingBoundary(
*     () => props.children,
*     () => props.fallback
*   ) as unknown as JSX.Element;
* }
* ```
*/
function createLoadingBoundary$1(fn, fallback, options) {
	return createCollectionBoundary(STATUS_PENDING, fn, () => fallback(), options?.on);
}
/**
* Lower-level primitive that backs the `<Errored>` flow control. Catches
* thrown errors inside `fn` and invokes `fallback(error, reset)` instead.
* `error` is an accessor for the latest captured error; `reset()` recomputes
* the failing sources so the boundary can attempt to recover.
*
* App code should use `<Errored fallback={...}>` instead — reach for this only
* when authoring custom boundary components.
*
* @example
* ```tsx
* // Custom boundary that wraps the primitive and adds telemetry.
* function TracedErrored(props: { fallback: (e: () => unknown) => JSX.Element; children: JSX.Element }) {
*   return createErrorBoundary(
*     () => props.children,
*     (err, reset) => {
*       reportError(err());
*       return props.fallback(err);
*     }
*   ) as unknown as JSX.Element;
* }
* ```
*/
function createErrorBoundary$1(fn, fallback) {
	return createCollectionBoundary(STATUS_ERROR, fn, (queue) => {
		return fallback(accessor(queue._error), () => {
			for (const source of queue._sources) recompute(source);
			schedule();
		});
	});
}
/**
* Coordinate the reveal timing of sibling loading boundaries.
*
* Accepts reactive accessors:
* - `order`: `"sequential"` (default) | `"together"` | `"natural"`.
*   - `"sequential"` — classic frontier reveal: siblings reveal in registration order
*     as each resolves; later siblings stay hidden until earlier ones complete.
*   - `"together"` — every direct slot stays on its fallback until the whole group
*     is "minimally ready" (each direct slot has produced its own first visible
*     content under its own order), then the whole group releases at once.
*   - `"natural"` — children reveal independently (as each resolves). At the top
*     level this is a no-op compared to not using `createRevealOrder`; the mode
*     exists for nesting, where the group registers as a single composite slot to
*     any enclosing `createRevealOrder`.
* - `collapsed`: only meaningful when `order === "sequential"`. When set, tail siblings
*   past the frontier suppress their own fallback output. Ignored under `"together"`
*   and `"natural"` — those orders have no frontier.
*
* Nested `createRevealOrder` groups compose: the inner controller registers as a
* single slot in the outer controller and is held on its fallbacks until the outer
* releases that slot. Once released, the inner controller runs its own order locally
* over anything still pending. There is no opt-out from an outer hold.
*
* "Minimally ready" is what an order considers its first visible content:
* - `sequential` — frontier-0 is minimally ready (leaf: on resolve; nested: via its
*   own minimal signal).
* - `together` — every direct slot is minimally ready.
* - `natural` — any direct slot has visible content (leaves on resolve; nested
*   composites via their own minimal signal).
*
* @example
* ```ts
* // Primitive form of `<Reveal>` — coordinate sibling loading boundaries
* // programmatically. App code uses the JSX `<Reveal>` component instead.
* // Both options are accessors so they can react to state changes.
* createRevealOrder(
*   () => renderSiblings(),
*   { order: () => mode(), collapsed: () => true }
* );
* ```
*/
function createRevealOrder$1(fn, options) {
	_revealUsed = true;
	const owner = createOwner();
	const parentController = getContext(RevealControllerContext);
	const order = options?.order || SEQUENTIAL_ACCESSOR, collapsed = options?.collapsed || FALSE_ACCESSOR;
	const controller = new RevealController(order, collapsed);
	setContext(RevealControllerContext, controller, owner);
	return runWithOwner(owner, () => {
		const value = fn();
		computed(() => {
			order();
			collapsed();
			controller._evaluate();
		});
		if (parentController) {
			controller._parentController = parentController;
			parentController._register(controller);
			cleanup(() => parentController._unregister(controller));
		}
		return value;
	});
}
/**
* Resolves a children value to its renderable form: unwraps zero-arg functions
* (accessors), recursively flattens arrays, and optionally skips
* non-rendering values (`null`, `undefined`, `true`, `false`, `""`).
*
* Used internally by flow components and by the renderer to walk a children
* tree. App code rarely needs this directly — see `children()` in `solid-js`
* for the user-facing helper that memoizes the result.
*
* @param children value or array of values to flatten
* @param options
*   - `skipNonRendered` — drop values that won't render
*   - `doNotUnwrap` — leave function children as-is (caller will resolve)
*
* @example
* ```ts
* // Custom renderer walking a children tree manually. Most authors should
* // use `children()` from solid-js, which memoizes the resolved value.
* function renderChildren(value: unknown): unknown {
*   return flatten(value, { skipNonRendered: true });
* }
* ```
*/
function flatten(children, options) {
	if (typeof children === "function" && !children.length) {
		if (options?.doNotUnwrap) return children;
		do
			children = children();
		while (typeof children === "function" && !children.length);
	}
	if (options?.skipNonRendered && (children == null || children === true || children === false || children === "")) return;
	if (Array.isArray(children)) {
		let results = [];
		if (flattenArray(children, results, options)) return () => {
			let nested = [];
			flattenArray(results, nested, {
				...options,
				doNotUnwrap: false
			});
			return nested;
		};
		return results;
	}
	return children;
}
function flattenArray(children, results = [], options) {
	let notReady = null;
	let needsUnwrap = false;
	for (let i = 0; i < children.length; i++) try {
		let child = children[i];
		if (typeof child === "function" && !child.length) {
			if (options?.doNotUnwrap) {
				results.push(child);
				needsUnwrap = true;
				continue;
			}
			do
				child = child();
			while (typeof child === "function" && !child.length);
		}
		if (Array.isArray(child)) needsUnwrap = flattenArray(child, results, options);
		else if (options?.skipNonRendered && (child == null || child === true || child === false || child === "")) {} else results.push(child);
	} catch (e) {
		if (!(e instanceof NotReadyError)) throw e;
		notReady = e;
	}
	if (notReady) throw notReady;
	return needsUnwrap;
}
var DEV$2 = DEV$1;
//#endregion
//#region node_modules/.pnpm/solid-js@2.0.0-rc.3/node_modules/solid-js/dist/dev.js
var $DEVCOMP = Symbol("COMPONENT_DEV");
function createContext(defaultValue, options) {
	const id = Symbol(options && options.name || "");
	function provider(props) {
		return createRoot(() => {
			setContext(provider, props.value);
			return children(() => props.children);
		});
	}
	provider.id = id;
	provider.defaultValue = defaultValue;
	return provider;
}
function useContext(context) {
	return getContext(context);
}
function children(fn) {
	const c = createMemo$1(fn, { lazy: true });
	const memo = createMemo$1(() => flatten(c()), {
		name: "children",
		lazy: true,
		sync: true
	});
	memo.toArray = () => {
		const v = memo();
		return Array.isArray(v) ? v : v != null ? [v] : [];
	};
	return memo;
}
function devComponent(Comp, props) {
	if (typeof Comp !== "function") throw new Error(`createComponent: expected a component function but got ${Comp === null ? "null" : typeof Comp}. A JSX tag resolved to a non-function value — check the import: a missing or misnamed export resolves to undefined.`);
	return createRoot(() => {
		const owner = getOwner();
		owner._component = {
			fn: Comp,
			props,
			name: Comp.name
		};
		Object.assign(Comp, { [$DEVCOMP]: true });
		return untrack(() => Comp(props), `<${Comp.name || "Anonymous"}>`);
	}, { transparent: true });
}
var NoHydrateContext = {
	id: Symbol("NoHydrateContext"),
	defaultValue: false
};
var sharedConfig = {
	hydrating: false,
	registry: void 0,
	done: false
};
function hydrationGetNextContextId() {
	const o = getOwner();
	if (!o) throw new Error(`getNextContextId cannot be used under non-hydrating context`);
	if (getContext(NoHydrateContext)) return void 0;
	return getNextChildId(o);
}
var _hydrationEndCallbacks = null;
var _pendingBoundaries = 0;
var _hydrationDone = false;
var _snapshotRootOwner = null;
function markTopLevelSnapshotScope() {
	if (_snapshotRootOwner) return;
	let owner = getOwner();
	if (!owner) return;
	while (owner._parent) owner = owner._parent;
	markSnapshotScope(owner);
	_snapshotRootOwner = owner;
}
function isHydrationInProgress() {
	return !_hydrationDone && (sharedConfig.hydrating || _pendingBoundaries > 0);
}
function onHydrationEnd(callback) {
	if (_hydrationDone || !sharedConfig.hydrating && _pendingBoundaries === 0) {
		queueMicrotask(callback);
		return;
	}
	if (!_hydrationEndCallbacks) _hydrationEndCallbacks = [];
	_hydrationEndCallbacks.push(callback);
}
function drainHydrationCallbacks() {
	if (_hydrationDone) return;
	_hydrationDone = true;
	_doneValue = true;
	clearSnapshots();
	setSnapshotCapture(false);
	flush();
	const cbs = _hydrationEndCallbacks;
	_hydrationEndCallbacks = null;
	if (cbs) for (const cb of cbs) cb();
	setTimeout(() => {
		if (sharedConfig.verifyHydration) sharedConfig.verifyHydration();
		if (globalThis._$HY) globalThis._$HY.done = true;
		sharedConfig.registry?.clear();
	});
}
function checkHydrationComplete() {
	if (!_hydratingValue && _pendingBoundaries === 0) drainHydrationCallbacks();
}
var _hydratingValue = false;
var _doneValue = false;
var _createMemo;
var _createSignal;
var _createErrorBoundary;
var _createRenderEffect;
var _createEffect;
var _createLoadingBoundary;
var _hydrateSignalLike;
var _hydrateStoreLike;
var _lazyHydrationLookup;
var MockPromise = /* @__PURE__ */ (() => {
	class MockPromise {
		catch() {
			return new MockPromise();
		}
		then() {
			return new MockPromise();
		}
		finally() {
			return new MockPromise();
		}
	}
	for (const k of [
		"all",
		"allSettled",
		"any",
		"race",
		"reject",
		"resolve"
	]) MockPromise[k] = () => new MockPromise();
	return MockPromise;
})();
function subFetch(fn, prev) {
	const ogFetch = fetch;
	const ogPromise = Promise;
	try {
		window.fetch = () => new MockPromise();
		Promise = MockPromise;
		const result = fn(prev);
		if (result && typeof result[Symbol.asyncIterator] === "function") result[Symbol.asyncIterator]().next();
		if (result && typeof result.then === "function") result.then(void 0, () => {});
		return result;
	} finally {
		window.fetch = ogFetch;
		Promise = ogPromise;
	}
}
function syncThenable(value) {
	return { then(fn) {
		fn(value);
	} };
}
function readHydratedValue(initP, refresh, options) {
	refresh();
	if (initP != null && typeof initP === "object") {
		if (hasLoadingWindow(options) && typeof initP.then === "function") return { then: initP.then.bind(initP) };
		if (initP.s === 2) {
			if (typeof initP.then === "function") initP.then(void 0, () => {});
			throw initP.v;
		}
		if (initP.s === 1) return initP.v;
	}
	return initP;
}
function readSerializedOrCompute(compute, prev, options) {
	const o = getOwner();
	if (sharedConfig.done || !sharedConfig.has(o.id)) return compute(prev);
	return readHydratedValue(sharedConfig.load(o.id), () => subFetch(compute, prev), options);
}
var UNASKED = { then() {} };
var LIVE_SOURCE = Symbol.for("solid.LiveSource");
var liveGate;
function armLiveTakeover() {
	if (!liveGate) {
		const [read, write] = createSignal$1(false);
		liveGate = read;
		onHydrationEnd(() => {
			liveGate = void 0;
			write(true);
		});
	}
	liveGate();
}
function hasLoadingWindow(options) {
	return options != null && typeof options === "object" && ("loadingValue" in options || options.seedLoadingValue === true);
}
function forwardIteratorReturn(it, value) {
	const returned = it.return?.(value);
	return returned && typeof returned.then === "function" ? returned : syncThenable(returned ?? {
		done: true,
		value
	});
}
function normalizeIterator(it, deferFirst) {
	let first = true;
	let buffered = null;
	return {
		next() {
			if (first) {
				first = false;
				const r = it.next();
				if (r && typeof r.then === "function") return r;
				return deferFirst ? Promise.resolve(r) : syncThenable(r);
			}
			if (buffered) {
				const b = buffered;
				buffered = null;
				return b;
			}
			let latest = it.next();
			if (latest && typeof latest.then === "function") return latest;
			let result = latest;
			while (!latest.done) {
				const peek = it.next();
				if (peek && typeof peek.then === "function") {
					buffered = peek;
					break;
				}
				latest = peek;
				if (!latest.done) result = latest;
				else if (result !== latest) buffered = Promise.resolve(latest);
			}
			return Promise.resolve(result);
		},
		return(value) {
			buffered = null;
			return forwardIteratorReturn(it, value);
		}
	};
}
function applyPatches(target, patches) {
	for (const patch of patches) {
		const path = patch[0];
		let current = target;
		for (let i = 0; i < path.length - 1; i++) current = current[path[i]];
		const key = path[path.length - 1];
		if (patch.length === 1) Array.isArray(current) ? current.splice(key, 1) : delete current[key];
		else if (patch.length === 3) current.splice(key, 0, patch[1]);
		else current[key] = patch[1];
	}
}
function isAsyncIterable(v) {
	return v != null && typeof v[Symbol.asyncIterator] === "function";
}
function createShadowDraft(realDraft) {
	const shadow = JSON.parse(JSON.stringify(realDraft));
	let useShadow = true;
	return {
		proxy: new Proxy(shadow, {
			get(_, prop) {
				return useShadow ? shadow[prop] : realDraft[prop];
			},
			set(_, prop, value) {
				if (useShadow) {
					shadow[prop] = value;
					return true;
				}
				return Reflect.set(realDraft, prop, value);
			},
			deleteProperty(_, prop) {
				if (useShadow) {
					delete shadow[prop];
					return true;
				}
				return Reflect.deleteProperty(realDraft, prop);
			},
			has(_, prop) {
				return prop in (useShadow ? shadow : realDraft);
			},
			ownKeys() {
				return Reflect.ownKeys(useShadow ? shadow : realDraft);
			},
			getOwnPropertyDescriptor(_, prop) {
				return Object.getOwnPropertyDescriptor(useShadow ? shadow : realDraft, prop);
			}
		}),
		activate() {
			useShadow = false;
		}
	};
}
function wrapFirstYield(iterable, activate) {
	const srcIt = iterable[Symbol.asyncIterator]();
	let first = true;
	return { [Symbol.asyncIterator]() {
		return {
			next() {
				const p = srcIt.next();
				if (first) {
					first = false;
					return p.then((r) => {
						activate();
						return r.done ? r : {
							done: false,
							value: void 0
						};
					});
				}
				return p;
			},
			return(value) {
				return forwardIteratorReturn(srcIt, value);
			}
		};
	} };
}
function hydrateSignalFromAsyncIterable(coreFn, compute, options) {
	const expectedId = peekNextChildId(getOwner());
	if (!sharedConfig.has(expectedId)) return null;
	const loaded = sharedConfig.load(expectedId);
	if (!isAsyncIterable(loaded)) return null;
	const base = normalizeIterator(loaded[Symbol.asyncIterator](), hasLoadingWindow(options));
	let terminal = false;
	const it = {
		next() {
			const p = base.next();
			return { then(res, rej) {
				return p.then((r) => {
					if (r.done) terminal = true;
					return res(r);
				}, (e) => {
					terminal = true;
					if (rej) return rej(e);
					throw e;
				});
			} };
		},
		return(value) {
			return base.return(value);
		}
	};
	const iterable = { [Symbol.asyncIterator]() {
		return it;
	} };
	return coreFn((prev) => {
		if (terminal) return compute(prev);
		subFetch(compute, prev);
		return iterable;
	}, options);
}
function hydrateStoreFromAsyncIterable(coreFn, fn, initialValue, options) {
	const expectedId = peekNextChildId(getOwner());
	if (!sharedConfig.has(expectedId)) return null;
	const loaded = sharedConfig.load(expectedId);
	if (!isAsyncIterable(loaded)) return null;
	const srcIt = loaded[Symbol.asyncIterator]();
	const loading = hasLoadingWindow(options);
	let isFirst = true;
	let buffered = null;
	let terminal = false;
	const fail = (e) => {
		terminal = true;
		throw e;
	};
	return coreFn((draft) => {
		if (terminal) return fn(draft);
		const { proxy } = createShadowDraft(draft);
		subFetch(fn, proxy);
		const process = (res) => {
			if (res.done) {
				terminal = true;
				return {
					done: true,
					value: void 0
				};
			}
			if (isFirst) {
				isFirst = false;
				setSnapshotCapture(false);
				try {
					if (Array.isArray(res.value)) {
						for (let i = 0; i < res.value.length; i++) draft[i] = res.value[i];
						draft.length = res.value.length;
					} else {
						for (const key of Object.keys(draft)) if (!(key in res.value)) delete draft[key];
						Object.assign(draft, res.value);
					}
				} finally {
					setSnapshotCapture(true);
				}
			} else applyPatches(draft, res.value);
			return {
				done: false,
				value: void 0
			};
		};
		return { [Symbol.asyncIterator]() {
			return {
				next() {
					if (isFirst) {
						const r = srcIt.next();
						if (r && typeof r.then === "function") return { then(fn, rej) {
							r.then((v) => {
								let out;
								try {
									out = process(v);
								} catch (e) {
									terminal = true;
									rej(e);
									return;
								}
								fn(out);
							}, (e) => {
								terminal = true;
								rej(e);
							});
						} };
						if (loading) return new Promise((resolvePull) => {
							onHydrationEnd(() => resolvePull(process(r)));
						});
						return syncThenable(process(r));
					}
					if (buffered) {
						const b = buffered;
						buffered = null;
						return b.then(process, fail);
					}
					let r = srcIt.next();
					if (r && typeof r.then === "function") return r.then(process, fail);
					return new Promise((resolvePull) => {
						onHydrationEnd(() => {
							let result = process(r);
							while (!r.done) {
								const peek = srcIt.next();
								if (peek && typeof peek.then === "function") {
									buffered = peek;
									break;
								}
								r = peek;
								if (!r.done) result = process(r);
							}
							resolvePull(result);
						});
					});
				},
				return(value) {
					buffered = null;
					return forwardIteratorReturn(srcIt, value);
				}
			};
		} };
	}, initialValue, options);
}
function materializeContainerTrace(marker) {
	const src = marker.$tr;
	if (src != null && src.__SEROVAL_STREAM__ === true) {
		const queue = [];
		let failed;
		let cursor = 0;
		let first = true;
		return createRoot(() => {
			const [version, setVersion] = createSignal$1(0);
			let live = false;
			const bump = () => live && setVersion((n) => n + 1);
			src.on({
				next(value) {
					queue.push(value);
					bump();
				},
				return() {},
				throw(error) {
					failed = { error };
					bump();
				}
			});
			live = true;
			return createProjection((draft) => {
				version();
				while (cursor < queue.length) {
					const value = queue[cursor++];
					if (first) {
						first = false;
						if (Array.isArray(value)) {
							for (let i = 0; i < value.length; i++) draft[i] = value[i];
							draft.length = value.length;
						} else Object.assign(draft, value);
					} else applyPatches(draft, value);
				}
				if (failed) throw failed.error;
				if (first) throw new NotReadyError(getOwner());
			}, marker.$ta ? [] : {});
		});
	}
	return createRoot(() => createProjection((draft) => ({ [Symbol.asyncIterator]() {
		const srcIt = src[Symbol.asyncIterator]();
		let first = true;
		return {
			next: () => Promise.resolve(srcIt.next()).then((res) => {
				if (res.done) return {
					done: true,
					value: void 0
				};
				if (first) {
					first = false;
					if (Array.isArray(res.value)) {
						for (let i = 0; i < res.value.length; i++) draft[i] = res.value[i];
						draft.length = res.value.length;
					} else Object.assign(draft, res.value);
				} else applyPatches(draft, res.value);
				return {
					done: false,
					value: void 0
				};
			}),
			return: (value) => forwardIteratorReturn(srcIt, value)
		};
	} }), marker.$ta ? [] : {}));
}
function withHydrationGate(create) {
	const [hydrated, setHydrated] = createSignal$1(false, { ownedWrite: true });
	const result = create(hydrated);
	setHydrated(true);
	return result;
}
function hydrateSignalLike(coreFn, fn, options) {
	markTopLevelSnapshotScope();
	const ssrSource = options?.ssrSource;
	if (ssrSource === "client") return withHydrationGate((hydrated) => coreFn((prev) => {
		if (!hydrated()) return UNASKED;
		return fn(prev);
	}, options));
	if (ssrSource === "hybrid" && sharedConfig.has(peekNextChildId(getOwner()))) {
		let takeover = false;
		const detect = (prev) => {
			const r = fn(prev);
			takeover = isAsyncIterable(r);
			return r;
		};
		return withHydrationGate((hydrated) => coreFn((prev) => {
			if (hydrated() && takeover) return fn(prev);
			return readSerializedOrCompute(detect, prev, options);
		}, options));
	}
	const aiResult = hydrateSignalFromAsyncIterable(coreFn, fn, options);
	if (aiResult !== null) return aiResult;
	return coreFn((prev) => {
		const o = getOwner();
		if (sharedConfig.done || !sharedConfig.has(o.id)) return fn(prev);
		let traced;
		const value = readHydratedValue(sharedConfig.load(o.id), () => traced = subFetch(fn, prev), options);
		if (traced != null && traced[LIVE_SOURCE]) armLiveTakeover();
		return value;
	}, options);
}
function hydratedCreateMemo(compute, options) {
	if (!sharedConfig.hydrating || options?.transparent) return createMemo$1(compute, options);
	return hydrateSignalLike(createMemo$1, compute, options);
}
function hydratedCreateSignal(fn, second) {
	if (typeof fn !== "function" || !sharedConfig.hydrating) return createSignal$1(fn, second);
	return hydrateSignalLike(createSignal$1, fn, second);
}
function hydratedCreateErrorBoundary(fn, fallback) {
	if (!sharedConfig.hydrating) return createErrorBoundary$1(fn, fallback);
	markTopLevelSnapshotScope();
	const expectedId = peekNextChildId(getOwner());
	if (sharedConfig.has(expectedId)) {
		const err = sharedConfig.load(expectedId);
		if (err !== void 0) {
			let hydrated = true;
			return createErrorBoundary$1(() => {
				if (hydrated) {
					hydrated = false;
					throw err;
				}
				return fn();
			}, fallback);
		}
	}
	return createErrorBoundary$1(fn, fallback);
}
function wrapStoreFn(fn, options) {
	return (draft) => readSerializedOrCompute(() => fn(draft), draft, options);
}
function hydrateStoreLikeFn(coreFn, fn, initialValue, options, ssrSource) {
	if (ssrSource === "client") return withHydrationGate((hydrated) => coreFn((draft) => {
		if (!hydrated()) return hasLoadingWindow(options) ? UNASKED : void 0;
		return fn(draft);
	}, initialValue, options));
	if (ssrSource === "hybrid") return withHydrationGate((hydrated) => coreFn((draft) => {
		const o = getOwner();
		if (!hydrated()) {
			if (sharedConfig.has(o.id)) return readHydratedValue(sharedConfig.load(o.id), () => subFetch(fn, draft), options);
			return fn(draft);
		}
		const { proxy, activate } = createShadowDraft(draft);
		const r = fn(proxy);
		return isAsyncIterable(r) ? wrapFirstYield(r, activate) : r;
	}, initialValue, options));
	const aiResult = hydrateStoreFromAsyncIterable(coreFn, fn, initialValue, options);
	if (aiResult !== null) return aiResult;
	return coreFn(wrapStoreFn(fn, options), initialValue, options);
}
function hydrateStoreLike(coreFn, fn, initialValue, options) {
	markTopLevelSnapshotScope();
	return hydrateStoreLikeFn(coreFn, fn, initialValue, options, options?.ssrSource);
}
function hydratedEffect(coreFn, compute, effectFn, options) {
	if (!sharedConfig.hydrating || options?.transparent) return coreFn(compute, effectFn, options);
	if (options?.ssrSource === "client") {
		let active = false;
		withHydrationGate((hydrated) => coreFn((prev) => {
			if (!hydrated()) return prev;
			active = true;
			return compute(prev);
		}, (next, prev) => {
			if (!active) return;
			return effectFn(next, prev);
		}, options));
		return;
	}
	markTopLevelSnapshotScope();
	coreFn((prev) => readSerializedOrCompute(compute, prev), effectFn, options);
}
function hydratedCreateRenderEffect(compute, effectFn, options) {
	return hydratedEffect(createRenderEffect$1, compute, effectFn, options);
}
function hydratedCreateEffect(compute, effectFn, options) {
	return hydratedEffect(createEffect$1, compute, effectFn, options);
}
function lazyHydrationLookup(comp, moduleUrl, exportName) {
	const o = getOwner();
	const key = o && o.id != null ? peekNextChildId(o) : void 0;
	const cached = key != null ? globalThis._$HY?.modules?.[key] : void 0;
	if (cached) {
		const component = exportName ? cached[exportName] : cached.default;
		if (typeof component !== "function") throw new Error(`lazy() (hydration id "${key}") preloaded a module whose "${exportName ?? "default"}" export is not a component. lazy() hydrates synchronously from the preloaded module; select a named export with the { export } option, or re-export the component as the module's default. Wrappers that pick an export at runtime inside the import thunk are not supported.`);
		return () => component;
	}
	if (!comp && moduleUrl) throw new Error(`lazy() module "${moduleUrl}" (hydration id "${key}") was not preloaded before hydration. Ensure it is inside a Loading boundary.`);
	return comp;
}
function enableHydration() {
	_createMemo = hydratedCreateMemo;
	_createSignal = hydratedCreateSignal;
	_createErrorBoundary = hydratedCreateErrorBoundary;
	_hydrateSignalLike = hydrateSignalLike;
	_hydrateStoreLike = hydrateStoreLike;
	_createRenderEffect = hydratedCreateRenderEffect;
	_createEffect = hydratedCreateEffect;
	_createLoadingBoundary = hydratedCreateLoadingBoundary;
	_lazyHydrationLookup = lazyHydrationLookup;
	sharedConfig.getNextContextId = hydrationGetNextContextId;
	sharedConfig.isHydrationInProgress = isHydrationInProgress;
	sharedConfig.onHydrationEnd = onHydrationEnd;
	const hy = globalThis._$HY;
	if (hy && !hy.fr) {
		if (!hy.f) hy.f = fragmentPolicy;
		hy.fr = {
			pending: anyFragmentPending,
			subscribe: subscribeFragments,
			claim: claimFragment,
			release: releaseFragment
		};
		const prevFe = hy.fe;
		hy.fe = (id, parent) => {
			prevFe && prevFe(id, parent);
			for (const sub of _revealSubs) sub(id, parent);
		};
		watchTruncation(hy);
	}
	_hydratingValue = sharedConfig.hydrating;
	_doneValue = sharedConfig.done;
	Object.defineProperty(sharedConfig, "hydrating", {
		get() {
			return _hydratingValue;
		},
		set(v) {
			const was = _hydratingValue;
			_hydratingValue = v;
			if (!was && v) {
				_hydrationDone = false;
				_doneValue = false;
				setSnapshotCapture(true);
				_snapshotRootOwner = null;
			} else if (was && !v) {
				if (_snapshotRootOwner) {
					releaseSnapshotScope(_snapshotRootOwner);
					_snapshotRootOwner = null;
				}
				checkHydrationComplete();
			}
		},
		configurable: true,
		enumerable: true
	});
	Object.defineProperty(sharedConfig, "done", {
		get() {
			return _doneValue;
		},
		set(v) {
			_doneValue = v;
			if (v) drainHydrationCallbacks();
		},
		configurable: true,
		enumerable: true
	});
}
var createMemo = (...args) => {
	return (_createMemo || createMemo$1)(...args);
};
var createSignal = (...args) => {
	return (_createSignal || createSignal$1)(...args);
};
var createErrorBoundary = (...args) => (_createErrorBoundary || createErrorBoundary$1)(...args);
function createRevealOrder(fn, options) {
	return createRevealOrder$1(fn, options);
}
var createOptimistic = (...args) => {
	return typeof args[0] === "function" && sharedConfig.hydrating ? _hydrateSignalLike(createOptimistic$1, args[0], args[1]) : createOptimistic$1(...args);
};
var createProjection = (...args) => {
	return sharedConfig.hydrating ? _hydrateStoreLike(createProjectionNext, args[0], args[1], args[2]) : createProjectionNext(...args);
};
var createStore = (...args) => {
	return typeof args[0] === "function" && sharedConfig.hydrating ? _hydrateStoreLike(createStore$1, args[0], args[1] ?? {}, args[2]) : createStore$1(...args);
};
var createOptimisticStore = (...args) => {
	return typeof args[0] === "function" && sharedConfig.hydrating ? _hydrateStoreLike(createOptimisticStoreNext, args[0], args[1] ?? {}, args[2]) : createOptimisticStoreNext(...args);
};
var createRenderEffect = (...args) => (_createRenderEffect || createRenderEffect$1)(...args);
var createEffect = (...args) => (_createEffect || createEffect$1)(...args);
function createBoundaryTrigger() {
	setSnapshotCapture(false);
	const [s, set] = createSignal$1(void 0, { equals: false });
	s();
	setSnapshotCapture(true);
	return set;
}
function resumeBoundaryHydration(o, id, set, release, shouldHydrate = true) {
	const scope = sharedConfig.boundaryScopes?.get(id);
	if (!release()) return;
	if (isDisposed(o)) {
		checkHydrationComplete();
		return;
	}
	const prevRegistry = sharedConfig.registry;
	const prevGather = sharedConfig.gather;
	if (scope) {
		sharedConfig.registry = scope.registry;
		sharedConfig.gather = scope.gather;
	}
	try {
		if (shouldHydrate) sharedConfig.gather?.(id);
		_hydratingValue = shouldHydrate;
		if (shouldHydrate) {
			markSnapshotScope(o);
			_snapshotRootOwner = o;
		}
		set();
		flush();
		if (shouldHydrate) _snapshotRootOwner = null;
		_hydratingValue = false;
		if (shouldHydrate) releaseSnapshotScope(o);
		flush();
	} finally {
		if (scope) {
			sharedConfig.registry = prevRegistry;
			sharedConfig.gather = prevGather;
		}
	}
	checkHydrationComplete();
}
function initBoundaryResume(o, id) {
	_pendingBoundaries++;
	sharedConfig.captureBoundaryScope?.(id);
	let released = false;
	const release = () => {
		if (released) return false;
		released = true;
		_pendingBoundaries--;
		sharedConfig.boundaryScopes?.delete(id);
		const claim = _fragments.get(id);
		if (claim) claim.claimed = false;
		return true;
	};
	onCleanup(() => {
		if (!isDisposed(o)) return;
		sharedConfig.cleanupFragment?.(id);
		if (release()) checkHydrationComplete();
	});
	const set = createBoundaryTrigger();
	return [
		set,
		(shouldHydrate) => resumeBoundaryHydration(o, id, set, release, shouldHydrate),
		release
	];
}
var _fragments = /* @__PURE__ */ new Map();
var _truncated = /* @__PURE__ */ new Set();
var _revealSubs = /* @__PURE__ */ new Set();
var _truncationRejectors = /* @__PURE__ */ new Map();
function fragmentState(id) {
	let f = _fragments.get(id);
	if (!f) _fragments.set(id, f = {});
	return f;
}
function fragmentPolicy(id) {
	const f = fragmentState(id);
	if (!_hydrationDone || f.claimed) return globalThis.$dfr(id);
	f.held = true;
	return 0;
}
function replayHeldFragment(id) {
	const f = _fragments.get(id);
	if (f && f.held) {
		f.held = false;
		globalThis.$dfr(id);
	}
}
function claimFragment(id) {
	fragmentState(id).claimed = true;
	replayHeldFragment(id);
}
function releaseFragment(id) {
	const f = _fragments.get(id);
	if (f) f.claimed = false;
}
function fragmentPending(hy, id) {
	if (_truncated.has(id)) return false;
	const ref = hy.r[id + "_fr"];
	if (!ref || typeof ref !== "object") return false;
	if (!ref.s) return true;
	if (hy.v && hy.v[id]) return false;
	if (!document.getElementById(id)) return false;
	return !!document.getElementById("pl-" + id);
}
function fragmentSuperseded(id) {
	const hy = globalThis._$HY;
	if (hy && hy.v && hy.v[id]) return false;
	if (document.getElementById(id)) return false;
	return !!document.getElementById("pl-" + id);
}
function anyFragmentPending() {
	const hy = globalThis._$HY;
	if (!hy || !hy.r) return false;
	for (const key in hy.r) if (key.length > 3 && key.endsWith("_fr") && fragmentPending(hy, key.slice(0, -3))) return true;
	return false;
}
function subscribeFragments(cb) {
	_revealSubs.add(cb);
	return () => _revealSubs.delete(cb);
}
function watchTruncation(hy) {
	if (typeof document === "undefined" || document.readyState !== "loading") return;
	document.addEventListener("DOMContentLoaded", () => {
		if (!hy.r) return;
		for (const key in hy.r) {
			if (key.length <= 3 || !key.endsWith("_fr")) continue;
			const ref = hy.r[key];
			if (ref && typeof ref === "object" && !ref.s) markTruncated(hy, key.slice(0, -3));
		}
		setTimeout(() => rejectTruncatedRefs(hy));
	}, { once: true });
}
function rejectTruncatedRefs(hy) {
	const R = globalThis.$R;
	if (!R || typeof R !== "object") return;
	let registryKeys;
	const sweep = (entry) => {
		if (!entry || typeof entry !== "object" || typeof entry.f !== "function" || !entry.p || typeof entry.p.then !== "function" || entry.p.s) return;
		if (!registryKeys) {
			registryKeys = /* @__PURE__ */ new Map();
			for (const key in hy.r) registryKeys.set(hy.r[key], key);
		}
		const key = registryKeys.get(entry.p);
		if (key !== void 0) {
			delete hy.r[key];
			return;
		}
		const err = /* @__PURE__ */ new Error("Hydration value was truncated: the stream ended before it settled.");
		entry.f(err);
		entry.p.s = 2;
		entry.p.v = err;
		entry.p.then(void 0, () => {});
	};
	for (const key in R) {
		const value = R[key];
		if (Array.isArray(value)) for (const entry of value) sweep(entry);
		else sweep(value);
	}
}
function markTruncated(hy, id) {
	if (_truncated.has(id)) return;
	_truncated.add(id);
	const err = /* @__PURE__ */ new Error(`Hydration fragment "${id}" was truncated: the stream ended before its content arrived.`);
	const ref = hy.r[id + "_fr"];
	if (ref && typeof ref === "object") {
		ref.s = 2;
		ref.v = err;
	}
	const reject = _truncationRejectors.get(id);
	if (reject) {
		_truncationRejectors.delete(id);
		reject(err);
	}
	for (const sub of _revealSubs) sub(id);
}
function fragmentAbort(id) {
	return new Promise((_, reject) => _truncationRejectors.set(id, reject));
}
function waitAndResume(p, resume, assetPromise, hydrateRejected = true, abort) {
	const data = (abort ? Promise.race([Promise.resolve(p), abort]) : Promise.resolve(p)).then(() => {
		if (p && typeof p === "object") p.s = 1;
		return true;
	}, (err) => {
		if (p && typeof p === "object") {
			p.s = 2;
			p.v = err;
		}
		return hydrateRejected;
	});
	if (!assetPromise) {
		data.then((shouldHydrate) => resume(shouldHydrate));
		return;
	}
	const assets = assetPromise.then(() => true, (err) => {
		reportAssetFailure(err);
		return false;
	});
	Promise.all([data, assets]).then(([dataHydrate, assetsOk]) => resume(assetsOk ? dataHydrate : false));
}
function reportAssetFailure(err) {
	console.error("Hydration module preload failed; rendering boundary content on the client:", err);
}
function scheduleResumeAfterAssets(id, resume, assetPromise) {
	sharedConfig.gather?.(id);
	const doResume = () => queueMicrotask(resume);
	if (assetPromise) {
		assetPromise.then(doResume, (err) => {
			reportAssetFailure(err);
			queueMicrotask(() => resume(false));
		});
		return true;
	}
	doResume();
	return false;
}
var createLoadingBoundary = (fn, fallback, options) => (_createLoadingBoundary || createLoadingBoundary$1)(fn, fallback, options);
function hydratedCreateLoadingBoundary(fn, fallback, options) {
	if (!sharedConfig.hydrating) return createLoadingBoundary$1(fn, fallback, options);
	let settledSerializationResumeQueued = false;
	return createMemo$1(() => {
		const o = getOwner();
		const id = o.id;
		let assetPromise;
		if (sharedConfig.hydrating && sharedConfig.has(id + "_assets")) {
			const mapping = sharedConfig.load(id + "_assets");
			if (mapping && typeof mapping === "object") assetPromise = sharedConfig.loadModuleAssets?.(mapping);
		}
		if (sharedConfig.hydrating && sharedConfig.has(id)) {
			const ref = sharedConfig.load(id);
			let p;
			if (ref) if (typeof ref !== "object" || ref.s == null) p = ref;
			else if (ref.s === 1 || ref.s === 2) sharedConfig.gather?.(id);
			else p = ref;
			if (ref && typeof ref === "object" && ref.s === 1 && p == null && !settledSerializationResumeQueued) {
				if (assetPromise) {
					settledSerializationResumeQueued = true;
					const [, resume] = initBoundaryResume(o, id);
					scheduleResumeAfterAssets(id, resume, assetPromise);
					return;
				}
				return createLoadingBoundary$1(fn, fallback, options);
			}
			if (p) {
				const [set, resume, release] = initBoundaryResume(o, id);
				if (p !== "$$f") waitAndResume(p, resume, assetPromise);
				else {
					const afterAssets = () => {
						if (!release()) return;
						set();
						checkHydrationComplete();
					};
					if (assetPromise) assetPromise.then(() => queueMicrotask(afterAssets), (err) => {
						reportAssetFailure(err);
						queueMicrotask(afterAssets);
					});
					else queueMicrotask(afterAssets);
				}
				return fallback();
			}
		}
		if (sharedConfig.hydrating && sharedConfig.has(id + "_fr") && !settledSerializationResumeQueued) {
			const fr = sharedConfig.load(id + "_fr");
			replayHeldFragment(id);
			if (fr && typeof fr === "object" && fr.s === 1 && !assetPromise && !fragmentSuperseded(id)) {
				sharedConfig.gather?.(id);
				return createLoadingBoundary$1(fn, fallback, options);
			}
			settledSerializationResumeQueued = true;
			const [, resume] = initBoundaryResume(o, id);
			if (fr && typeof fr === "object" && fr.s === 1 && fragmentSuperseded(id)) {
				const resumeFresh = () => resume(false);
				if (assetPromise) assetPromise.then(() => queueMicrotask(resumeFresh), (err) => {
					reportAssetFailure(err);
					queueMicrotask(resumeFresh);
				});
				else queueMicrotask(resumeFresh);
				return fallback();
			}
			if (fr && typeof fr === "object" && (fr.s === 1 || fr.s === 2)) {
				if (fr.s === 2) {
					fr.catch?.(() => {});
					const resumeRejected = () => resume(false);
					if (assetPromise) assetPromise.then(() => queueMicrotask(resumeRejected), (err) => {
						reportAssetFailure(err);
						queueMicrotask(resumeRejected);
					});
					else queueMicrotask(resumeRejected);
					return;
				}
				scheduleResumeAfterAssets(id, resume, assetPromise);
				return;
			}
			claimFragment(id);
			waitAndResume(fr, resume, assetPromise, false, fragmentAbort(id));
			return fallback();
		}
		if (assetPromise && !sharedConfig.has(id)) {
			const [, resume] = initBoundaryResume(o, id);
			assetPromise.then(() => resume(), (err) => {
				reportAssetFailure(err);
				resume(false);
			});
			return;
		}
		return createLoadingBoundary$1(fn, fallback, options);
	});
}
function NoHydration(props) {
	return runWithOwner(createOwner(), () => {
		setContext(NoHydrateContext, true);
		if (sharedConfig.hydrating) return void 0;
		return props.children;
	});
}
function Hydration(props) {
	return props.children;
}
function createComponent(Comp, props) {
	return devComponent(Comp, props || {});
}
function lazy(fn, options, moduleUrl) {
	const exportName = options?.export;
	if (typeof options === "string") throw new Error("lazy() moduleUrl moved to the third argument: lazy(fn, options?, moduleUrl?). Pass { export } options second, or undefined.");
	let comp;
	let p;
	const load = () => {
		if (p) return p;
		const cur = p = fn();
		cur.then((mod) => {
			comp = () => exportName ? mod[exportName] : mod.default;
		}, () => {
			if (p === cur) p = void 0;
		});
		return cur;
	};
	const wrap = (props) => {
		if (sharedConfig.hydrating) comp = _lazyHydrationLookup(comp, moduleUrl, exportName);
		let local = comp;
		if (!local) {
			load();
			local = createMemo$1(() => load().then((mod) => exportName ? mod[exportName] : mod.default));
		}
		let Comp;
		return createMemo$1(() => (Comp = (comp || local)()) ? untrack(() => {
			Object.assign(Comp, { [$DEVCOMP]: true });
			return Comp(props);
		}) : "", { sync: true });
	};
	wrap.preload = load;
	wrap.moduleUrl = moduleUrl;
	return wrap;
}
var counter = 0;
function createUniqueId() {
	return sharedConfig.hydrating ? sharedConfig.getNextContextId() : `cl-${counter++}`;
}
var narrowedError = (name) => `Attempting to access a stale value from <${name}> that could possibly be undefined. This may occur because you are reading the accessor returned from the component at a time where it has already been unmounted. We recommend cleaning up any stale timers or async, or reading from the initial condition.`;
function For(props) {
	const options = "fallback" in props ? {
		keyed: props.keyed,
		fallback: () => props.fallback
	} : { keyed: props.keyed };
	options.name = "<For>";
	return mapArray(() => props.each, props.children, options);
}
function Repeat(props) {
	const options = "fallback" in props ? { fallback: () => props.fallback } : {};
	options.from = () => props.from;
	options.name = "<Repeat>";
	return repeat(() => props.count, (index) => typeof props.children === "function" ? props.children(index) : props.children, options);
}
function Show(props) {
	const keyed = props.keyed;
	const conditionValue = createMemo$1(() => props.when, { name: "condition value" });
	const condition = keyed ? conditionValue : createMemo$1(conditionValue, {
		equals: (a, b) => !a === !b,
		name: "condition",
		sync: true
	});
	return createMemo$1(() => {
		const c = condition();
		if (c) {
			const child = props.children;
			return typeof child === "function" && child.length > 0 ? keyed ? untrack(() => child(c), "<Show>") : untrack(() => child(() => {
				if (!untrack(condition)) throw narrowedError("Show");
				return conditionValue();
			}), "<Show>") : child;
		}
		return props.fallback;
	}, {
		name: "value",
		sync: true
	});
}
function Switch(props) {
	const chs = children(() => props.children);
	const switchFunc = createMemo$1(() => {
		const mps = chs.toArray();
		let func = () => void 0;
		for (let i = 0; i < mps.length; i++) {
			const index = i;
			const mp = mps[i];
			if (mp == null) continue;
			const prevFunc = func;
			const conditionValue = createMemo$1(() => prevFunc() ? void 0 : mp.when, { name: "condition value" });
			const condition = mp.keyed ? conditionValue : createMemo$1(conditionValue, {
				equals: (a, b) => !a === !b,
				name: "condition",
				sync: true
			});
			func = () => {
				const prev = prevFunc();
				if (prev) return prev;
				const c = condition();
				return c ? [
					index,
					c,
					conditionValue,
					mp
				] : void 0;
			};
		}
		return func;
	}, { sync: true });
	return createMemo$1(() => {
		const sel = switchFunc()();
		if (!sel) return props.fallback;
		const [index, value, conditionValue, mp] = sel;
		const child = mp.children;
		return typeof child === "function" && child.length > 0 ? mp.keyed ? untrack(() => child(value), "<Match>") : untrack(() => child(() => {
			if (untrack(switchFunc)()?.[0] !== index) throw narrowedError("Match");
			return conditionValue();
		}), "<Match>") : child;
	}, {
		name: "eval conditions",
		sync: true
	});
}
function Match(props) {
	return props;
}
function Errored(props) {
	return createErrorBoundary(() => props.children, (err, reset) => {
		const f = props.fallback;
		if (typeof f !== "function" || f.length == 0) console.error(err());
		return typeof f === "function" && f.length ? f(err, reset) : f;
	});
}
function Loading(props) {
	return createLoadingBoundary(() => props.children, () => props.fallback, "on" in props ? { on: () => props.on } : void 0);
}
function Reveal(props) {
	return createRevealOrder$1(() => props.children, {
		order: () => props.order ?? "sequential",
		collapsed: () => !!props.collapsed
	});
}
function ssrHandleError() {}
function ssrScope(fn) {
	return fn;
}
function runInServerComponentScope(fn) {
	return fn();
}
function creationStamp() {
	return 0;
}
function inServerComponentScope() {
	return false;
}
function getProjectionTrace(value) {}
var DEV = DEV$2;
if (globalThis) if (!globalThis.Solid$$) globalThis.Solid$$ = true;
else console.warn("You appear to have multiple instances of Solid. This can lead to unexpected behavior.");
//#endregion
export { flatten as $, enableHydration as A, $PROXY as B, createProjection as C, createStore as D, createSignal as E, runInServerComponentScope as F, affects as G, $TRACK as H, sharedConfig as I, createRoot as J, createOwner as K, ssrHandleError as L, inServerComponentScope as M, lazy as N, createUniqueId as O, materializeContainerTrace as P, enforceLoadingBoundary as Q, ssrScope as R, createOptimisticStore as S, untrack as St, createRevealOrder as T, NotReadyError as U, $REFRESH as V, action as W, deep as X, createTrackedEffect as Y, enableExternalSource as Z, createEffect as _, resetErrorHalt as _t, Hydration as a, isEqual as at, createMemo as b, snapshot as bt, NoHydrateContext as c, latest as ct, Reveal as d, omit as dt, flush as et, Show as f, onCleanup as ft, createContext as g, repeat as gt, createComponent as h, refresh as ht, For as i, isDisposed as it, getProjectionTrace as j, creationStamp as k, NoHydration as l, mapArray as lt, children as m, reconcile as mt, DEV as n, getObserver as nt, Loading as o, isPending as ot, Switch as p, onSettled as pt, createReaction as q, Errored as r, getOwner as rt, Match as s, isWrappable as st, $DEVCOMP as t, getNextChildId as tt, Repeat as u, merge as ut, createErrorBoundary as v, resolve as vt, createRenderEffect as w, createOptimistic as x, storePath as xt, createLoadingBoundary as y, runWithOwner as yt, useContext as z };
