import { inject } from 'vue';

// Another module's composable that calls `inject`, as vue-router's
// `useRoute()` does: the compiler can't see what it calls.
export function useMode() {
	return String(inject('mode', 'none'));
}

// A function named `inject` that isn't Vue's.
export function lookup(token: string) {
	return token.length;
}
export { lookup as inject };
