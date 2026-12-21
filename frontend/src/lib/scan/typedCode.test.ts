import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ holdersOf: vi.fn(), items: vi.fn() }));
vi.mock('$lib/api/entities', () => ({
	entities: { holdersOf: mocks.holdersOf, get: vi.fn() },
}));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: mocks.items } }));

import { peekTypedCode, typedCodeOf } from './typedCode';

describe('typedCodeOf', () => {
	it('accepts exact asset IDs and valid EANs', () => {
		expect(typedCodeOf('001-281')?.kind).toBe('asset');
		expect(typedCodeOf(' a1281 ')?.kind).toBe('asset');
		expect(typedCodeOf('4006381333931')?.kind).toBe('barcode');
	});

	it('rejects everything else', () => {
		for (const q of ['', 'drill', '4006381333932', '1110', '2024-2025', 'drill 001-281']) {
			expect(typedCodeOf(q), q).toBeNull();
		}
	});
});

describe('peekTypedCode', () => {
	it('answers null for plain text without asking the server', async () => {
		expect(await peekTypedCode('drill')).toBeNull();
		expect(mocks.holdersOf).not.toHaveBeenCalled();
	});

	it('looks an asset ID up and words what the rule would open', async () => {
		mocks.holdersOf.mockResolvedValue({
			assetId: '001-281',
			holders: [
				{
					id: 'd',
					name: 'Drill',
					isLocation: false,
					archived: false,
					assetId: '001-281',
					thumbnailId: null,
					path: [],
				},
			],
		});
		const result = await peekTypedCode('a1281');
		expect(result?.text).toBe('Open 001-281 · Drill');
		expect(result?.decision).toEqual({ open: 'item', itemId: 'd' });
	});

	it('sends a barcode with no match to the barcode page', async () => {
		mocks.items.mockResolvedValue({ code: '4006381333931', items: [] });
		const result = await peekTypedCode('4006381333931');
		expect(result?.text).toBe('Open 4006381333931 · product barcode');
	});
});
