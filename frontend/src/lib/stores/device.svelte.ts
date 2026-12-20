/**
 * Device switches shared by the whole app (spec #37, "Two switches").
 *
 * - `device.kind` / `isTouch` / `isMouse`: touch when the primary pointer is
 *   coarse (`(pointer: coarse)`), else mouse. Gates Scan, BLE, the move task
 *   and onboarding: none of them exist on a mouse device.
 * - `device.isWide`: viewport is 1024px or more (`(min-width: 1024px)`),
 *   regardless of device kind. Picks the desktop shell over the phone shell.
 *
 * Both are reactive (Svelte 5 runes): read them inside `$derived`, `$effect`
 * or a template and they update when the pointer type or width changes.
 * Outside a browser (tests, no `matchMedia`) the device is a narrow mouse.
 *
 * ```svelte
 * {#if device.isTouch}<ScanButton />{/if}
 * ```
 */

export type DeviceKind = 'touch' | 'mouse';

export const COARSE_POINTER_QUERY = '(pointer: coarse)';
export const WIDE_LAYOUT_QUERY = '(min-width: 1024px)';

/** The slice of `window` this module needs; injectable for tests. */
export interface MediaQuerySource {
	matchMedia(query: string): {
		readonly matches: boolean;
		addEventListener(type: 'change', listener: () => void): void;
		removeEventListener(type: 'change', listener: () => void): void;
	};
}

export function createDevice(source: MediaQuerySource | undefined) {
	let coarse = $state(false);
	let wide = $state(false);
	const cleanups: Array<() => void> = [];

	function track(query: string, set: (value: boolean) => void): void {
		if (!source) return;
		const mql = source.matchMedia(query);
		const update = () => set(mql.matches);
		update();
		mql.addEventListener('change', update);
		cleanups.push(() => mql.removeEventListener('change', update));
	}

	track(COARSE_POINTER_QUERY, (v) => (coarse = v));
	track(WIDE_LAYOUT_QUERY, (v) => (wide = v));

	return {
		/** `'touch'` when the primary pointer is coarse, else `'mouse'`. */
		get kind(): DeviceKind {
			return coarse ? 'touch' : 'mouse';
		},
		get isTouch(): boolean {
			return coarse;
		},
		get isMouse(): boolean {
			return !coarse;
		},
		/** Viewport is at least 1024px wide (any device kind). */
		get isWide(): boolean {
			return wide;
		},
		/** Stop listening for changes. */
		destroy(): void {
			cleanups.splice(0).forEach((fn) => fn());
		},
	};
}

/** The app-wide device. */
export const device = createDevice(
	typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window : undefined
);
