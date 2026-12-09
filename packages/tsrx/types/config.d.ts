import type { Platform } from './index';

export interface BuildPlatformResolutionOptions {
	/** Project root used to find the nearest tsconfig and referenced projects. */
	root?: string;
	/** Explicit tsconfig path, resolved relative to `root`. */
	tsconfig?: string;
	/** Optional integration override; it must agree with tsconfig when both exist. */
	platform?: Platform;
	/** Name included in actionable errors. */
	integration?: string;
}

export function resolveBuildPlatform(
	options?: BuildPlatformResolutionOptions,
): Platform | undefined;

/**
 * The tsconfig files `resolveBuildPlatform` reads for these options: the
 * selected tsconfig, its `extends` chain, and its project references with
 * theirs.
 */
export function getBuildPlatformConfigFiles(options?: BuildPlatformResolutionOptions): string[];

export interface BuildStrictResolutionOptions {
	/** Project root used to find the nearest tsconfig and referenced projects. */
	root?: string;
	/** Explicit tsconfig path, resolved relative to `root`. */
	tsconfig?: string;
	/** Optional integration override; it must agree with tsconfig when both exist. */
	strict?: boolean;
	/** Name included in actionable errors. */
	integration?: string;
}

export function validateStrict(value: unknown, optionName?: string): boolean | undefined;
export function resolveBuildStrict(options?: BuildStrictResolutionOptions): boolean | undefined;

/** Effective `compilerOptions.jsx` of the nearest tsconfig above a file or directory, including `extends`. */
export function resolveTsconfigJsx(
	searchPath: string,
	cache?: Map<string, unknown>,
): string | undefined;
