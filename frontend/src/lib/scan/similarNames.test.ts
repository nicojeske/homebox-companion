import { describe, expect, it, vi } from 'vitest';
import { findSimilarItems, significantWords, rankByOverlap } from './similarNames';

const STABILO_TITLE = 'Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5 Pieces';

/** Homebox's search as the app sees it: a case-insensitive substring match on the name. */
function fakeHomebox(names: string[]) {
	const inventory = names.map((name, i) => ({ id: `item-${i}`, name }));
	return vi.fn(async (q: string) =>
		inventory.filter((item) => item.name.toLowerCase().includes(q.toLowerCase()))
	);
}

describe('significantWords', () => {
	it('keeps the words that name the product, without brand, sizes, counts and short words', () => {
		expect(significantWords(STABILO_TITLE, 'STABILO')).toEqual([
			'point',
			'fineliner',
			'marker',
			'pen',
			'azure',
		]);
	});

	it('drops pack and quantity words and repeats', () => {
		expect(significantWords('AmazonBasics USB Cable 2-Pack, USB cable 6 ft', 'Amazon')).toEqual([
			'amazonbasics',
			'usb',
			'cable',
		]);
	});

	it('is empty without a title', () => {
		expect(significantWords('', null)).toEqual([]);
		expect(significantWords('5 Pieces 0.4mm', null)).toEqual([]);
	});
});

describe('rankByOverlap', () => {
	it('puts the names sharing most words first and drops names sharing none', () => {
		const items = [
			{ id: 'a', name: 'Blue marker' },
			{ id: 'b', name: 'Garden hose' },
			{ id: 'c', name: 'Point fineliner pens' },
		];
		expect(rankByOverlap(items, ['point', 'fineliner', 'marker', 'pen']).map((i) => i.id)).toEqual([
			'c',
			'a',
		]);
	});
});

describe('findSimilarItems', () => {
	it('finds an item named in other words than the long looked-up title', async () => {
		const search = fakeHomebox([
			'Stabilo Point 88 Fineliner pens',
			'Garden hose',
			'Whiteboard marker',
			'Cordless Drill',
		]);

		const found = await findSimilarItems(STABILO_TITLE, 'STABILO', search);

		expect(found.map((i) => i.name)).toEqual([
			'Stabilo Point 88 Fineliner pens',
			'Whiteboard marker',
		]);
	});

	it('finds nothing, and asks Homebox nothing, without significant words', async () => {
		const search = fakeHomebox(['Garden hose']);

		expect(await findSimilarItems('5 Pieces', null, search)).toEqual([]);
		expect(search).not.toHaveBeenCalled();
	});

	it('keeps at most `limit` items', async () => {
		const search = fakeHomebox(['Pen 1', 'Pen 2', 'Pen 3', 'Pen 4']);

		expect(await findSimilarItems('Gel Pen', null, search, 2)).toHaveLength(2);
	});
});
