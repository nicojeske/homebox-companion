import { describe, expect, it, vi } from 'vitest';
import { BEEP_STORAGE_KEY, ScanFeedback } from './feedback.svelte';

function memoryStorage(initial: Record<string, string> = {}) {
	const store = new Map(Object.entries(initial));
	return {
		store,
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
	};
}

describe('Beep on scan', () => {
	it('is off by default: a successful scan plays no tone', () => {
		const tone = vi.fn();
		const feedback = new ScanFeedback({ storage: memoryStorage(), tone });
		expect(feedback.beep).toBe(false);
		feedback.signal(true);
		expect(tone).not.toHaveBeenCalled();
	});

	it('adds a tone to the success feedback once on, and is remembered on this device', () => {
		const storage = memoryStorage();
		const tone = vi.fn();
		new ScanFeedback({ storage, tone }).setBeep(true);
		tone.mockClear();

		const later = new ScanFeedback({ storage, tone });
		expect(later.beep).toBe(true);
		later.signal(true);
		expect(tone).toHaveBeenCalledTimes(1);
		expect(later.flash?.ok).toBe(true);
	});

	it('plays the tone when switched on, so you hear what you chose', () => {
		const tone = vi.fn();
		new ScanFeedback({ storage: memoryStorage(), tone }).setBeep(true);
		expect(tone).toHaveBeenCalledTimes(1);
	});

	it('never beeps on a failure', () => {
		const tone = vi.fn();
		const feedback = new ScanFeedback({
			storage: memoryStorage({ [BEEP_STORAGE_KEY]: 'on' }),
			tone,
		});
		feedback.signal(false);
		expect(tone).not.toHaveBeenCalled();
		expect(feedback.flash?.ok).toBe(false);
	});

	it('switching it off stops the tone', () => {
		const storage = memoryStorage({ [BEEP_STORAGE_KEY]: 'on' });
		const tone = vi.fn();
		const feedback = new ScanFeedback({ storage, tone });
		feedback.setBeep(false);
		feedback.signal(true);
		expect(tone).not.toHaveBeenCalled();
		expect(storage.store.has(BEEP_STORAGE_KEY)).toBe(false);
	});
});

describe('the Move outcomes', () => {
	it('each buzzes its own way and beeps its own tone when Beep is on', () => {
		const vibrate = vi.fn();
		Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
		const tone = vi.fn();
		const feedback = new ScanFeedback({
			storage: memoryStorage({ [BEEP_STORAGE_KEY]: 'on' }),
			tone,
		});
		const outcomes = ['moved', 'already', 'returned', 'failed'] as const;
		const flashes = outcomes.map((outcome) => {
			feedback.signal(outcome);
			return feedback.flash?.ok;
		});
		expect(new Set(vibrate.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(4);
		expect(tone.mock.calls.map((c) => c[0])).toEqual([...outcomes]);
		expect(flashes).toEqual([true, true, true, false]);
	});
});
