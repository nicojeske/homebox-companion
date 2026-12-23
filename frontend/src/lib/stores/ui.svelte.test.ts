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

	const undo = (run = () => {}) => ({ action: { label: 'Undo', run, undoes: true } });

	it('shows one toast at a time: a new one takes the place of the current one at once', () => {
		uiStore.showToast('one');
		uiStore.showToast('two');

		expect(uiStore.toasts.map((t) => t.message)).toEqual(['two']);
	});

	it('replaces a toast whose button is not Undo', () => {
		uiStore.showToast('Printed', 'success', 10_000, {
			action: { label: 'Reprint last', run: () => {} },
		});
		uiStore.showToast('Saved');

		expect(shown()).toEqual(['Saved']);
	});

	it('keeps an Undo toast for its full time beside the toasts that come after it', () => {
		vi.useFakeTimers();
		uiStore.showToast('Tile removed', 'success', 10_000, undo());
		uiStore.showToast('one');
		uiStore.showToast('two');
		expect(shown()).toEqual(['Tile removed', 'two']);

		vi.advanceTimersByTime(9_000);
		expect(shown()).toEqual(['Tile removed']);
		vi.advanceTimersByTime(1_500);
		expect(shown()).toEqual([]);
	});

	it('never stacks more than two: of several Undo toasts the newest stays', () => {
		uiStore.showToast('first', 'success', 10_000, undo());
		uiStore.showToast('second', 'success', 10_000, undo());
		expect(shown()).toEqual(['first', 'second']);

		uiStore.showToast('Saved');
		expect(shown()).toEqual(['second', 'Saved']);
	});

	it('leaves a persistent toast (an update) alone', () => {
		uiStore.showToast('Update available', 'update', 0, { persistent: true });
		uiStore.showToast('one');
		uiStore.showToast('two');

		expect(shown()).toEqual(['Update available', 'two']);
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
