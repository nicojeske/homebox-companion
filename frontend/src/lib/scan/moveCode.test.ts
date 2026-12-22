import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';
import type { EntityHolder } from '$lib/api/entities';
import { classifyMoveCode } from './moveCode';

const get = vi.fn();
const holdersOf = vi.fn();
const nextTag = vi.fn();
const barcodeItems = vi.fn();
const lookups = { get, holdersOf, nextTag, barcodeItems };

function holder(
	id: string,
	name: string,
	isLocation: boolean,
	thumbnailId: string | null = null
): EntityHolder {
	return { id, name, isLocation, archived: false, assetId: '000-003', thumbnailId, path: [] };
}

describe('classifyMoveCode', () => {
	beforeEach(() => {
		get.mockReset();
		holdersOf.mockReset();
		nextTag.mockReset();
		barcodeItems.mockReset();
	});

	it('takes a location tag as a location', async () => {
		expect(await classifyMoveCode({ kind: 'location', locationId: 'l1' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'l1',
		});
	});

	it('takes an asset ID held by one item as that item, with its name and photo', async () => {
		holdersOf.mockResolvedValue({
			assetId: '000-007',
			holders: [holder('i1', 'Drill', false, 'ph1')],
		});
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-007' }, lookups)).toEqual({
			kind: 'item',
			itemId: 'i1',
			name: 'Drill',
			photoId: 'ph1',
		});
	});

	it("takes a location's own asset ID as a location", async () => {
		holdersOf.mockResolvedValue({ assetId: '000-002', holders: [holder('l9', 'Garage', true)] });
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-002' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'l9',
		});
	});

	const nobody = (assetId: string) => {
		holdersOf.mockResolvedValue({ assetId, holders: [] });
		return classifyMoveCode({ kind: 'asset', assetId }, lookups);
	};

	it('says a spare, automatic or unknown number is on no item', async () => {
		nextTag.mockResolvedValue(400);
		for (const assetId of ['000-250', '999-002', '000-000']) {
			expect(await nobody(assetId)).toEqual({ notForTask: `${assetId} isn't on any item` });
		}
		nextTag.mockResolvedValue(null);
		expect(await nobody('000-250')).toEqual({ notForTask: "000-250 isn't on any item" });
	});

	it('says a number that was never printed was not', async () => {
		nextTag.mockResolvedValue(400);
		expect(await nobody('001-500')).toEqual({ notForTask: 'No tag 001-500 has been printed' });
	});

	it('says a number on several items is on several items', async () => {
		holdersOf.mockResolvedValue({
			assetId: '000-007',
			holders: [holder('a', 'A', false), holder('b', 'B', false)],
		});
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-007' }, lookups)).toEqual({
			notForTask: '000-007 is on several items',
		});
	});

	describe('product barcode', () => {
		const code = {
			kind: 'barcode' as const,
			gtin: '4006381333931',
			format: 'ean13' as const,
			raw: '4006381333931',
		};
		const match = (id: string, status: 'home' | 'lent' | 'gone' = 'home') => ({
			id,
			name: `Item ${id}`,
			assetId: null,
			thumbnailId: 'ph',
			archived: status === 'gone',
			path: [],
			state: { status, loan: null },
		});
		const found = (...items: ReturnType<typeof match>[]) =>
			barcodeItems.mockResolvedValue({ code: code.gtin, items });

		it('takes the one item that has it, lent out too, leaving gone ones out', async () => {
			found(match('g', 'gone'), match('a', 'lent'));
			expect(await classifyMoveCode(code, lookups)).toEqual({
				kind: 'item',
				itemId: 'a',
				name: 'Item a',
				photoId: 'ph',
			});
			expect(barcodeItems).toHaveBeenCalledWith('4006381333931');
		});

		it('lists several to pick from', async () => {
			found(match('a'), match('g', 'gone'), match('b'));
			expect(await classifyMoveCode(code, lookups)).toEqual({
				kind: 'choose',
				items: [match('a'), match('b')],
			});
		});

		it('says when no item has it, gone ones not counted', async () => {
			found(match('g', 'gone'));
			expect(await classifyMoveCode(code, lookups)).toEqual({
				notForTask: 'No item has this barcode',
			});
		});
	});

	it('looks an entity label up: item or location, or says it is missing', async () => {
		get.mockResolvedValueOnce(holder('e1', 'Drill', false));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e1', raw: 'x' }, lookups)).toEqual({
			kind: 'item',
			itemId: 'e1',
			name: 'Drill',
			photoId: null,
		});
		get.mockResolvedValueOnce(holder('e2', 'Shelf', true));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e2', raw: 'x' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'e2',
		});
		get.mockRejectedValueOnce(new ApiError(404, 'nope'));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e3', raw: 'x' }, lookups)).toEqual({
			notForTask: 'No item or location has the ID e3',
		});
	});
});
