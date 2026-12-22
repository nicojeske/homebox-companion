import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: {
		tags: [{ id: 't1', name: 'Cables' }],
		fetchTags: async () => [{ id: 't1', name: 'Cables' }],
	},
}));

import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { replaceCard, splitCards } from './cardSplit';

function original(): ShelfCardRecord {
	const form = new QuickAddForm();
	form.setLocation({ id: 'bin', path: 'Garage > Bin' }, null);
	form.type('name', 'Cables');
	form.set('assetTag', '001-100', null);
	form.set('barcode', '4006381333931', 'scan');
	form.setTags([{ id: 'def', name: 'Inbox' }]);
	return {
		id: 'c2',
		tileId: 't1',
		form: form.snapshot(),
		photoIds: ['shelf', 'close'],
		crop: {
			originalId: 'shelf',
			photoId: 'crop',
			edit: {
				rotation: { quarterTurns: 0, straighten: 0 },
				crop: { x: 0, y: 0, width: 10, height: 10 },
			},
		},
	};
}

describe('splitCards', () => {
	let cards: ShelfCardRecord[];
	beforeEach(async () => {
		cards = await splitCards(original(), [
			{ name: 'USB cable', quantity: 1, suggested_tags: ['Cables'] },
			{ name: 'HDMI cable', quantity: 1 },
		]);
	});

	it('makes a card per item with the same photos, crop and the original location', () => {
		expect(cards.map((c) => c.form.fields.name.value)).toEqual(['USB cable', 'HDMI cable']);
		expect(
			cards.every((c) => c.photoIds.join() === 'shelf,close' && c.crop?.photoId === 'crop')
		).toBe(true);
		expect(cards.every((c) => c.form.location?.id === 'bin' && c.tileId === 't1')).toBe(true);
		expect(new Set(cards.map((c) => c.id)).size).toBe(2);
		expect(cards[0].id).not.toBe('c2');
	});

	it('records the pieces as different things, so they are not flagged as lookalikes of each other', () => {
		expect(cards[0].differentFrom).toBeUndefined();
		expect(cards[1].differentFrom).toEqual([cards[0].id]);
	});

	it('keeps the tag number and barcode on the first card only, and the non-AI Tags on all', () => {
		expect(cards[0].form.fields.assetTag.value).toBe('001-100');
		expect(cards[0].form.fields.barcode.value).toBe('4006381333931');
		expect(cards[1].form.fields.assetTag.value).toBe('');
		expect(cards[1].form.fields.barcode.value).toBe('');
		expect(cards.map((c) => c.form.tags.map((t) => t.name))).toEqual([['Inbox'], ['Inbox']]);
		expect(cards[0].form.tagOffers).toEqual(['Cables']);
	});
});

describe('replaceCard', () => {
	it('puts the new cards where the old one stood and moves the mark', () => {
		const card = (id: string) =>
			({ id, tileId: 't', form: {}, photoIds: [] }) as unknown as ShelfCardRecord;
		const record = {
			cards: [card('a'), card('b'), card('c')],
			marks: { tile: null, card: 'b' },
		} as unknown as ShelfSessionRecord;
		expect(replaceCard(record, 'b', [card('x'), card('y')])).toBe(true);
		expect(record.cards.map((c) => c.id)).toEqual(['a', 'x', 'y', 'c']);
		expect(record.marks.card).toBe('x');
		expect(replaceCard(record, 'zz', [card('q')])).toBe(false);
	});
});
