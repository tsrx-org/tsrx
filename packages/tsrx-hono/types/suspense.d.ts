import type { Suspense as HonoSuspense } from 'hono/jsx';

/**
 * Hono's server `Suspense`, which the server compiler renders a
 * `@try … @pending` through. When the fallback fails, a child that rejects
 * later stays handled.
 */
export declare const Suspense: typeof HonoSuspense;
