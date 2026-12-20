import { describe, expect, it } from 'vitest';
import { createDevice, type MediaQuerySource } from './device.svelte';

/** A fake `matchMedia` whose queries can be flipped from the test. */
function fakeMedia(initial: Record<string, boolean>) {
	const state = { ...initial };
	const listeners = new Map<string, Set<() => void>>();
	const source: MediaQuerySource = {
		matchMedia(query: string) {
			return {
				get matches() {
					return state[query] ?? false;
				},
				addEventListener(_: 'change', cb: () => void) {
					if (!listeners.has(query)) listeners.set(query, new Set());
					listeners.get(query)!.add(cb);
				},
				removeEventListener(_: 'change', cb: () => void) {
					listeners.get(query)?.delete(cb);
				},
			};
		},
	};
	return {
		source,
		set(query: string, value: boolean) {
			state[query] = value;
			listeners.get(query)?.forEach((cb) => cb());
		},
		listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
	};
}

const COARSE = '(pointer: coarse)';
const WIDE = '(min-width: 1024px)';

describe('device', () => {
	it('is touch when the primary pointer is coarse', () => {
		const d = createDevice(fakeMedia({ [COARSE]: true }).source);
		expect(d.kind).toBe('touch');
		expect(d.isTouch).toBe(true);
		expect(d.isMouse).toBe(false);
	});

	it('is mouse otherwise', () => {
		const d = createDevice(fakeMedia({ [COARSE]: false }).source);
		expect(d.kind).toBe('mouse');
		expect(d.isMouse).toBe(true);
	});

	it('is wide from 1024px, independent of device kind', () => {
		const m = fakeMedia({ [COARSE]: true, [WIDE]: true });
		const d = createDevice(m.source);
		expect(d.isWide).toBe(true);
		expect(d.kind).toBe('touch');
	});

	it('updates when the pointer type or width changes', () => {
		const m = fakeMedia({ [COARSE]: false, [WIDE]: false });
		const d = createDevice(m.source);
		m.set(COARSE, true);
		m.set(WIDE, true);
		expect(d.kind).toBe('touch');
		expect(d.isWide).toBe(true);
		m.set(WIDE, false);
		expect(d.isWide).toBe(false);
	});

	it('falls back to mouse and narrow without matchMedia (SSR, tests)', () => {
		const d = createDevice(undefined);
		expect(d.kind).toBe('mouse');
		expect(d.isWide).toBe(false);
	});

	it('stops listening after destroy()', () => {
		const m = fakeMedia({});
		const d = createDevice(m.source);
		expect(m.listenerCount()).toBe(2);
		d.destroy();
		expect(m.listenerCount()).toBe(0);
	});
});
