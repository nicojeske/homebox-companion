import { describe, expect, it } from 'vitest';
import { ZONE_REFUSAL } from '$lib/utils/assetId';
import type { ScannedCode } from '$lib/utils/scanCode';
import { classifyShelfCode, type ShelfCodeLookups } from './shelfCode';

const holder = (id: string, name: string, isLocation = false) =>
	({ id, name, isLocation, thumbnailId: null }) as never;

function lookups(over: Partial<ShelfCodeLookups> & { holders?: unknown[] } = {}): ShelfCodeLookups {
	return {
		get: async () => {
			throw new Error('not found');
		},
		holdersOf: async (assetId) => ({ assetId, holders: (over.holders ?? []) as never[] }),
		nextTag: async () => 100,
		heldInSession: () => null,
		...over,
	};
}
const asset = (assetId: string): ScannedCode => ({ kind: 'asset', assetId }) as ScannedCode;

describe('classifyShelfCode', () => {
	it('a product barcode is stored', async () => {
		expect(
			await classifyShelfCode({ kind: 'barcode', gtin: '123' } as ScannedCode, lookups())
		).toEqual({
			kind: 'barcode',
			gtin: '123',
		});
	});
	it('a location code is a location', async () => {
		expect(
			await classifyShelfCode({ kind: 'location', locationId: 'L1' } as ScannedCode, lookups())
		).toEqual({ kind: 'location', locationId: 'L1' });
	});
	it('a tag on nothing, below the Next tag number, is spare', async () => {
		expect(await classifyShelfCode(asset('000-044'), lookups())).toEqual({
			kind: 'spare',
			assetId: '000-044',
		});
	});
	it('at or above the Next tag number is refused: not printed', async () => {
		expect(await classifyShelfCode(asset('000-100'), lookups())).toMatchObject({
			kind: 'refused',
			message: 'No tag 000-100 has been printed',
		});
	});
	it('999-000 and up on nothing is refused as an automatic ID', async () => {
		expect(await classifyShelfCode(asset('999-001'), lookups())).toMatchObject({
			kind: 'refused',
			message: '999-001 is an automatic asset ID on nothing',
		});
	});
	it('999-000 and up on an item gets the zone wording', async () => {
		expect(
			await classifyShelfCode(asset('999-001'), lookups({ holders: [holder('i1', 'Drill')] }))
		).toMatchObject({ kind: 'refused', message: ZONE_REFUSAL });
	});
	it('a tag held by an item is held', async () => {
		expect(
			await classifyShelfCode(asset('000-044'), lookups({ holders: [holder('i1', 'Drill')] }))
		).toEqual({
			kind: 'held',
			assetId: '000-044',
			holder: { id: 'i1', name: 'Drill', isLocation: false },
		});
	});
	it('a tag held by one location is that location', async () => {
		expect(
			await classifyShelfCode(asset('000-044'), lookups({ holders: [holder('L2', 'Shed', true)] }))
		).toEqual({ kind: 'location', locationId: 'L2' });
	});
	it('the session is checked first, without a server call', async () => {
		let called = false;
		const found = await classifyShelfCode(
			asset('000-044'),
			lookups({
				heldInSession: () => 't2',
				holdersOf: async () => {
					called = true;
					return { assetId: '', holders: [] };
				},
			})
		);
		expect(found).toEqual({ kind: 'heldInSession', assetId: '000-044', holderId: 't2' });
		expect(called).toBe(false);
	});
	it('an unset Next tag number or a failed lookup does not block', async () => {
		expect(
			await classifyShelfCode(asset('000-500'), lookups({ nextTag: async () => null }))
		).toMatchObject({
			kind: 'spare',
		});
		expect(
			await classifyShelfCode(
				asset('000-044'),
				lookups({
					holdersOf: async () => {
						throw new Error('down');
					},
				})
			)
		).toMatchObject({ kind: 'spare' });
	});
});
