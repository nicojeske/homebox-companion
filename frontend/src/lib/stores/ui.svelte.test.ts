import { afterEach, describe, expect, it, vi } from 'vitest';
import { uiStore } from './ui.svelte';

function shown(): string[] {
	return uiStore.toasts.filter((t) => !t.exiting).map((t) => t.message);
}

describe('toast stack', () => {
	afterEach(() => {
		uiStore.clearAllToasts();
		vi.useRealTimers();
	});

	it('keeps two toasts on screen: a third pushes the oldest off', () => {
		vi.useFakeTimers();
		for (const message of ['one', 'two', 'three']) {
			uiStore.showToast(message);
			vi.advanceTimersByTime(60);
		}

		expect(shown()).toEqual(['two', 'three']);
	});

	it('shows every toast of a group (a burst of scans), and they take one place in the stack', () => {
		vi.useFakeTimers();
		// Scans 60 ms apart, as from a BLE scanner.
		for (const n of [1, 2, 3, 4]) {
			uiStore.showToast(`00${n} · a later scan wins`, 'info', undefined, { group: 'scan-burst' });
			vi.advanceTimersByTime(60);
		}
		uiStore.showToast('Saved');
		vi.advanceTimersByTime(60);
		uiStore.showToast('No tag 000-060 has been printed', 'warning');
		vi.advanceTimersByTime(60);

		expect(shown()).toEqual([
			'001 · a later scan wins',
			'002 · a later scan wins',
			'003 · a later scan wins',
			'004 · a later scan wins',
			'No tag 000-060 has been printed',
		]);
	});
});
