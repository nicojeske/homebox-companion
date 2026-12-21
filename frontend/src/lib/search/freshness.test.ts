import { describe, expect, it, vi } from 'vitest';
import { STALE_AFTER_MS, updatedAgo, watchFreshness } from './freshness';

function fakeDoc() {
	const listeners = new Set<() => void>();
	return {
		visibilityState: 'visible' as DocumentVisibilityState,
		addEventListener: (_: 'visibilitychange', l: () => void) => listeners.add(l),
		removeEventListener: (_: 'visibilitychange', l: () => void) => listeners.delete(l),
		set(state: DocumentVisibilityState) {
			this.visibilityState = state;
			listeners.forEach((l) => l());
		},
		listeners,
	};
}

describe('index freshness', () => {
	it('refreshes when the app opens', () => {
		const refresh = vi.fn();
		watchFreshness(refresh, fakeDoc());
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('refreshes when the tab comes back after 10 minutes or more, not sooner', () => {
		const refresh = vi.fn();
		const doc = fakeDoc();
		let t = 0;
		watchFreshness(refresh, doc, () => t);
		refresh.mockClear();

		doc.set('hidden');
		t = STALE_AFTER_MS - 1;
		doc.set('visible');
		expect(refresh).not.toHaveBeenCalled();

		doc.set('hidden');
		t += STALE_AFTER_MS;
		doc.set('visible');
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('stops listening when stopped', () => {
		const doc = fakeDoc();
		const stop = watchFreshness(vi.fn(), doc);
		stop();
		expect(doc.listeners.size).toBe(0);
	});
});

describe('updatedAgo', () => {
	const now = Date.parse('2026-12-21T12:00:00Z');
	it('says how long ago the index was refreshed', () => {
		expect(updatedAgo('2026-12-21T11:59:30Z', now)).toBe('Updated just now');
		expect(updatedAgo('2026-12-21T11:57:00Z', now)).toBe('Updated 3 min ago');
		expect(updatedAgo('2026-12-21T10:00:00Z', now)).toBe('Updated 2 h ago');
		expect(updatedAgo('2026-12-20T11:00:00Z', now)).toBe('Updated 1 day ago');
		expect(updatedAgo('2026-12-17T11:00:00Z', now)).toBe('Updated 4 days ago');
	});

	it('says nothing before the first refresh', () => {
		expect(updatedAgo(null, now)).toBeNull();
		expect(updatedAgo('nonsense', now)).toBeNull();
	});
});
