/**
 * The TypeScript versions TSRX's JavaScript tooling runs on, and the messages
 * shown when a project resolves a `typescript` package it cannot use.
 *
 * TypeScript 7 (`typescript@7`) is the native compiler: its npm package only
 * launches the platform binary and exposes no JavaScript API. Everything that
 * hosts TypeScript through Volar (the tsserver plugin, the classic TSRX language
 * server, and `tsrx-tsc` on the classic path) therefore needs TypeScript 5.9 or
 * 6 installed. The native path needs no other TypeScript: `@tsrx/content-mapper`
 * and the TSRX language server's native backend read `tsconfig.json` and resolve
 * compilers themselves (`tsconfig-resolution.js`, `package-resolution.js`), and
 * TypeScript 7 type-checks `.tsrx` files through the mapper, which needs
 * TypeScript 7.1: the 7.0 releases have no content-mapper protocol. `tsrx-tsc`
 * runs that native path itself when the installed `typescript` is such a build
 * (`native-tsc.js`), so one command serves every supported TypeScript line.
 */

/** The `typescript` versions whose JavaScript API TSRX runs on. */
export const SUPPORTED_TYPESCRIPT_RANGE = '^5.9.3 || ^6.0.0';

/**
 * The oldest TypeScript 7 build `@tsrx/content-mapper` supports (`tsc
 * --runExternalCode`, `tsc --lsp`): the first 7.1 nightly whose `tsc --watch`
 * recompiles after an edit (microsoft/TypeScript#64351). The content-mapper
 * protocol itself arrived in `7.1.0-dev.20260822.1`. The VS Code "TypeScript 7
 * Nightly" extension version that bundles it is `0.<date>.<n>` for the same date.
 */
export const MINIMUM_NATIVE_TYPESCRIPT_VERSION = '7.1.0-dev.20260923.1';

/**
 * The oldest TypeScript 7 build that reads a content mapper's default
 * `extensions` from its package manifest (`typescript.contentMapper.extensions`,
 * microsoft/TypeScript#65047, merged 2026-11-11), so a `contentMappers` entry may
 * leave out `"extensions"`. Users get it from 7.1.2, the first stable release of
 * TypeScript 7.1; this is the first nightly cut after the merge, and `7.1.1-rc`
 * has it too. Older builds ignore the manifest field and reject an entry without
 * `"extensions"`, and so does `7.1.0-beta`, which is dated before the merge
 * although it ranks above every 7.1.0 nightly by version order.
 */
export const MINIMUM_MANIFEST_EXTENSIONS_TYPESCRIPT_VERSION = '7.1.0-dev.20261112.1';

/**
 * Where the gaps in TypeScript 7 support and their upstream issues are tracked:
 * the tracking issue, which outlives the pull request that added the support.
 */
export const TYPESCRIPT_7_TRACKING_URL = 'https://github.com/tsrx-org/tsrx/issues/136';

/** One sentence to append to every message that mentions TypeScript 7. */
export const TYPESCRIPT_7_SUPPORT_NOTE = `TypeScript 7 support for .tsrx files is not complete yet; the gaps and the upstream TypeScript issues behind them are tracked in ${TYPESCRIPT_7_TRACKING_URL}. If you run into one that is not listed there, please file a new issue on the tsrx repository.`;

/**
 * @param {string} version
 * @returns {number}
 */
export function typescript_major(version) {
	return Number.parseInt(version, 10);
}

/**
 * Whether a `typescript` package version is the native compiler (7 and up),
 * whose package has no JavaScript API.
 * @param {string} version
 * @returns {boolean}
 */
export function is_native_typescript_package(version) {
	return typescript_major(version) >= 7;
}

/**
 * @typedef {object} ParsedTypeScriptVersion
 * @property {number[]} core `major.minor.patch` as numbers.
 * @property {'nightly' | 'prerelease' | 'release'} channel
 * @property {Array<number | string>} prerelease The dot-separated prerelease
 *   identifiers, numeric ones as numbers.
 */

/**
 * @param {string} version
 * @returns {ParsedTypeScriptVersion}
 */
function parse_typescript_version(version) {
	const [core_part, prerelease_part] = version.trim().split('-', 2);
	const core = core_part.split('.').map((part) => Number.parseInt(part, 10) || 0);
	while (core.length < 3) core.push(0);
	if (prerelease_part === undefined || prerelease_part === '') {
		return { core, channel: 'release', prerelease: [] };
	}
	const prerelease = prerelease_part
		.split('.')
		.map((part) => (/^\d+$/.test(part) ? Number.parseInt(part, 10) : part));
	return { core, channel: prerelease[0] === 'dev' ? 'nightly' : 'prerelease', prerelease };
}

const CHANNEL_ORDER = { nightly: 0, prerelease: 1, release: 2 };

/**
 * Order two `typescript` package versions. Semantic versioning except in one
 * respect: TypeScript's `-dev.<yyyymmdd>.<n>` nightlies are cut before the
 * betas and release candidates of the same `major.minor.patch`, so a
 * `-beta` or `-rc` build ranks above every nightly of that version, not
 * below it as plain identifier order would say.
 * @param {string} a
 * @param {string} b
 * @returns {number} Negative when `a` is older than `b`, positive when newer, `0` when equal.
 */
export function compare_typescript_versions(a, b) {
	const left = parse_typescript_version(a);
	const right = parse_typescript_version(b);
	for (let index = 0; index < 3; index++) {
		if (left.core[index] !== right.core[index]) {
			return left.core[index] - right.core[index];
		}
	}
	if (left.channel !== right.channel) {
		return CHANNEL_ORDER[left.channel] - CHANNEL_ORDER[right.channel];
	}
	const length = Math.max(left.prerelease.length, right.prerelease.length);
	for (let index = 0; index < length; index++) {
		const left_part = left.prerelease[index];
		const right_part = right.prerelease[index];
		if (left_part === right_part) continue;
		if (left_part === undefined) return -1;
		if (right_part === undefined) return 1;
		if (typeof left_part === 'number' && typeof right_part === 'number') {
			return left_part - right_part;
		}
		if (typeof left_part === 'number') return -1;
		if (typeof right_part === 'number') return 1;
		return left_part < right_part ? -1 : 1;
	}
	return 0;
}

/**
 * Whether a `typescript` package version is a native TypeScript 7 build that
 * speaks the content-mapper protocol and is at least
 * {@link MINIMUM_NATIVE_TYPESCRIPT_VERSION}, so `tsc --runExternalCode` can
 * type-check `.tsrx` files through `@tsrx/content-mapper`.
 * @param {string} version
 * @returns {boolean}
 */
export function has_content_mapper_protocol(version) {
	return (
		is_native_typescript_package(version) &&
		compare_typescript_versions(version, MINIMUM_NATIVE_TYPESCRIPT_VERSION) >= 0
	);
}

/**
 * Whether a `typescript` package version is a native TypeScript 7 build that
 * reads a content mapper's default `extensions` from its package manifest, so a
 * `contentMappers` entry for `@tsrx/content-mapper` may leave out `"extensions"`.
 * See {@link MINIMUM_MANIFEST_EXTENSIONS_TYPESCRIPT_VERSION}.
 * @param {string} version
 * @returns {boolean}
 */
export function supports_manifest_default_extensions(version) {
	if (!is_native_typescript_package(version)) return false;
	const parsed = parse_typescript_version(version);
	// `7.1.0-beta` was published before the support landed (2026-10-20).
	if (
		parsed.channel === 'prerelease' &&
		parsed.prerelease[0] === 'beta' &&
		parsed.core[0] === 7 &&
		parsed.core[1] === 1 &&
		parsed.core[2] === 0
	) {
		return false;
	}
	return compare_typescript_versions(version, MINIMUM_MANIFEST_EXTENSIONS_TYPESCRIPT_VERSION) >= 0;
}

/** @typedef {'tsrx-tsc'} TypeScriptConsumer The language server finds its own (`find-typescript.js`). */

/**
 * The message to show when `typescript` resolved to a package the given tool
 * cannot run on, or `undefined` when it can. `tsrx-tsc` runs on the classic
 * range through Volar and on TypeScript 7 builds with the content-mapper
 * protocol through native `tsc`; only a TypeScript 7 build older than
 * {@link MINIMUM_NATIVE_TYPESCRIPT_VERSION} (the stable 7.0 releases and the
 * earlier 7.1 nightlies) is unsupported there.
 * @param {{ version?: string } | string | undefined} typescript The `typescript` module, or its version.
 * @param {TypeScriptConsumer} tool
 * @returns {string | undefined}
 */
export function unsupported_typescript_message(typescript, tool) {
	const version = typeof typescript === 'string' ? typescript : typescript?.version;
	if (typeof version !== 'string' || !is_native_typescript_package(version)) {
		return undefined;
	}
	const resolved = `resolved typescript@${version}, the native TypeScript compiler, whose npm package has no JavaScript API.`;
	switch (tool) {
		case 'tsrx-tsc':
			if (has_content_mapper_protocol(version)) {
				return undefined;
			}
			return `tsrx-tsc ${resolved} tsrx-tsc runs TypeScript 7 through "tsc --runExternalCode" and @tsrx/content-mapper, which needs TypeScript 7.1 with the content-mapper protocol (${MINIMUM_NATIVE_TYPESCRIPT_VERSION} or newer; install typescript@latest), or TypeScript ${SUPPORTED_TYPESCRIPT_RANGE} through Volar. ${TYPESCRIPT_7_SUPPORT_NOTE}`;
	}
}
