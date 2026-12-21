import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/items', () => ({ items: { checkAssetId: vi.fn() } }));

import { items } from '$lib/api/items';
import { AssetIdRefusalCheck } from './assetIdRefusal.svelte';

const saw = { id: 'other', name: 'Saw', isLocation: false };

beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(items.checkAssetId).mockReset();
});

afterEach(() => vi.useRealTimers());

describe('the inline Asset ID check', () => {
	it('refuses the automatic zone at once, without asking the server', () => {
		const check = new AssetIdRefusalCheck();

		check.check('999-000');

		expect(check.refusal).toEqual({
			message: '999-000 and up are automatic asset IDs',
			holder: null,
		});
		expect(items.checkAssetId).not.toHaveBeenCalled();
	});

	it('asks the server once typing pauses and names the holder', async () => {
		vi.mocked(items.checkAssetId).mockResolvedValue({
			ok: false,
			code: 'held',
			message: "Asset ID 001-110 is already on item 'Saw'",
			holder: saw,
		});
		const check = new AssetIdRefusalCheck();

		check.check('a111', 'i1');
		check.check('a1110', 'i1');
		await vi.advanceTimersByTimeAsync(400);

		expect(items.checkAssetId).toHaveBeenCalledTimes(1);
		expect(items.checkAssetId).toHaveBeenCalledWith('a1110', 'i1', expect.any(AbortSignal));
		expect(check.refusal?.holder).toEqual(saw);
	});

	it('clears for an empty or unreadable value, and when the server cannot be asked', async () => {
		const check = new AssetIdRefusalCheck();
		check.check('999-001');
		check.check('');
		expect(check.refusal).toBeNull();

		vi.mocked(items.checkAssetId).mockRejectedValue(new Error('offline'));
		check.check('001-110');
		await vi.advanceTimersByTimeAsync(400);
		expect(check.refusal).toBeNull();
	});
});
