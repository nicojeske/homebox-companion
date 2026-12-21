import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfirmedItem } from '$lib/types';

const mocks = vi.hoisted(() => ({
	create: vi.fn(),
	moveAssetId: vi.fn(),
	uploadAttachment: vi.fn(),
	delete: vi.fn(),
}));

vi.mock('$lib/api/index', () => ({ items: mocks }));
vi.mock('$lib/utils/token', () => ({ hasToken: () => true }));

import { SubmissionService } from './submission.svelte';

function confirmed(overrides: Partial<ConfirmedItem> = {}): ConfirmedItem {
	return {
		name: 'Measuring Cups',
		quantity: 1,
		sourceImageIndex: 0,
		confirmed: true,
		...overrides,
	};
}

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.create.mockResolvedValue({ created: [{ id: 'new-item' }], errors: [] });
	mocks.moveAssetId.mockResolvedValue({
		assetId: '000-008',
		previousAssetId: 0,
		holder: { id: 'cups', name: 'Old Cups', isLocation: false },
	});
});

describe('SubmissionService, a tag that moves from another holder (Move tag here in Capture/Review)', () => {
	it('creates the item without the number, then moves the number onto it', async () => {
		const service = new SubmissionService();
		const order: string[] = [];
		mocks.create.mockImplementation(async (data) => {
			order.push(`create asset_id=${data.items[0].asset_id ?? 'none'}`);
			return { created: [{ id: 'new-item' }], errors: [] };
		});
		mocks.moveAssetId.mockImplementation(async (assetId: string, itemId: string) => {
			order.push(`move ${assetId} -> ${itemId}`);
			return {
				assetId,
				previousAssetId: 0,
				holder: { id: 'cups', name: 'Old Cups', isLocation: false },
			};
		});

		const result = await service.submitAll(
			[
				confirmed({
					asset_id: '000-008',
					asset_id_move_from: { id: 'cups', name: 'Old Cups', isLocation: false },
				}),
			],
			'loc',
			null
		);

		expect(order).toEqual(['create asset_id=none', 'move 000-008 -> new-item']);
		expect(result.successCount).toBe(1);
	});

	it('an item without a move keeps sending its asset ID with the create', async () => {
		const service = new SubmissionService();

		await service.submitAll([confirmed({ asset_id: '000-031' })], 'loc', null);

		expect(mocks.create.mock.calls[0][0].items[0].asset_id).toBe('000-031');
		expect(mocks.moveAssetId).not.toHaveBeenCalled();
	});

	it('a failed move leaves the item created, and says the tag did not move', async () => {
		const service = new SubmissionService();
		mocks.moveAssetId.mockRejectedValue(new Error('Nobody holds 000-008 any more'));

		const result = await service.submitAll(
			[
				confirmed({
					asset_id: '000-008',
					asset_id_move_from: { id: 'cups', name: 'Old Cups', isLocation: false },
				}),
			],
			'loc',
			null
		);

		expect(result.partialSuccessCount).toBe(1);
		expect(result.errors).toEqual([
			'Measuring Cups: Created, but 000-008 was not moved from Old Cups: Nobody holds 000-008 any more',
		]);
	});
});
