import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/barcode', () => ({ barcode: {} }));
vi.mock('$lib/api/entities', () => ({ entities: {} }));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: () => 'Garage' } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));

import { newSessionRecord, type ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { addTile } from '$lib/shelf/tiles';
import { ShelfReview } from './shelfReview.svelte';
import { shelfThisIsIt } from './shelfThisIsIt.svelte';

const card = (id: string, name: string): ShelfCardRecord =>
	({
		id,
		tileId: 't',
		photoIds: ['p'],
		form: {
			fields: {
				name: { value: name, source: null, pills: [] },
				assetTag: { value: '', source: null, pills: [] },
			},
			moveFrom: null,
		},
	}) as unknown as ShelfCardRecord;

function setup(busy: (cardId: string) => boolean = () => false) {
	const record = newSessionRecord('shelf', 'review', 0);
	record.cards = [card('a', 'Saw'), card('b', 'Drill')];
	const toasts: { message: string; undo?: () => void }[] = [];
	const warns: string[] = [];
	const removed: string[][] = [];
	const review = new ShelfReview({
		session: {
			record,
			update: (change: (r: typeof record) => void) => change(record),
			removePhotos: async (ids: readonly string[]) => void removed.push([...ids]),
		},
		toast: (message, undo) => toasts.push({ message, undo }),
		warn: (m) => warns.push(m),
		busy,
	});
	return { review, record, toasts, warns, removed };
}

describe('ShelfReview', () => {
	it('refuses scans while the list of existing candidates or the checklist is open', async () => {
		const { review, record, warns } = setup();
		const code = { kind: 'location', locationId: 'garage' } as const;
		review.openExisting('a');
		expect(await review.scan.onCode(code)).toBe(false);
		review.closeExisting();
		shelfThisIsIt.target = { id: 'i1', name: 'Saw' } as never;
		expect(await review.scan.onCode(code)).toBe(false);
		shelfThisIsIt.close();
		expect(warns).toEqual(['Answer this first', 'Answer this first']);
		expect(record.cards[0].form.location).toBeUndefined();
	});

	it('× leaves a card out with an Undo that puts it back', () => {
		const { review, record, toasts } = setup();
		review.leaveCardOut('a');
		expect(record.cards.map((c) => c.id)).toEqual(['b']);
		expect(toasts[0].message).toBe('Left out.');
		toasts[0].undo!();
		expect(record.cards.map((c) => c.id)).toEqual(['a', 'b']);
	});

	it('Same thing leaves the later card out as the same thing and Undo restores it', () => {
		const { review, record, toasts } = setup();
		review.sameThing('b', 'a');
		expect(record.cards.map((c) => c.id)).toEqual(['a']);
		expect(record.leftOut[0].reason).toMatchObject({ kind: 'same', cardId: 'a' });
		toasts[0].undo!();
		expect(record.cards.map((c) => c.id)).toEqual(['a', 'b']);
	});

	describe('the tag of a card left out', () => {
		const tag = (record: ReturnType<typeof setup>['record'], id: string, value = '000-107') => {
			const card = record.cards.find((c) => c.id === id)!;
			card.form.fields.assetTag = { value, source: 'printed', pills: [] };
			card.form.moveFrom = { id: 'i', name: 'Old', isLocation: false };
		};
		const tagOf = (record: ReturnType<typeof setup>['record'], id: string) =>
			record.cards.find((c) => c.id === id)!.form;

		it('Undo brings it back, with the item it moves from', () => {
			const { review, record, toasts } = setup();
			tag(record, 'a');
			review.leaveCardOut('a');
			expect(record.leftOut[0].card.form.fields.assetTag.value).toBe('');
			toasts[0].undo!();
			expect(tagOf(record, 'a').fields.assetTag).toMatchObject({
				value: '000-107',
				source: 'printed',
			});
			expect(tagOf(record, 'a').moveFrom).toMatchObject({ id: 'i' });
		});

		it('Undo does not when another card or a tile took it since', () => {
			const { review, record, toasts } = setup();
			tag(record, 'a');
			review.leaveCardOut('a');
			tag(record, 'b');
			toasts[0].undo!();
			expect(tagOf(record, 'a').fields.assetTag.value).toBe('');
			record.cards[1].form.fields.assetTag.value = '';
			tag(record, 'a');
			review.leaveCardOut('a');
			addTile(record, 'p9').number = '000-107';
			toasts[1].undo!();
			expect(tagOf(record, 'a').fields.assetTag.value).toBe('');
		});

		it.each([
			['the earlier card had none', ''],
			['the earlier card has its own', '000-001'],
		])('Undo of Same thing brings it back when %s', (_name, own) => {
			const { review, record, toasts } = setup();
			if (own) tag(record, 'a', own);
			tag(record, 'b');
			review.sameThing('b', 'a');
			toasts[0].undo!();
			expect(tagOf(record, 'a').fields.assetTag.value).toBe(own);
			expect(tagOf(record, 'b').fields.assetTag.value).toBe('000-107');
		});

		it('Put back later does not', () => {
			const { review, record } = setup();
			tag(record, 'a');
			review.leaveCardOut('a');
			review.putBack('a');
			expect(tagOf(record, 'a').fields.assetTag.value).toBe('');
		});
	});

	describe('a card Submit all is writing, or has written', () => {
		it('is not left out, renamed, merged or given a tag, and says why', async () => {
			const { review, record, warns, toasts } = setup((id) => id === 'a');
			const before = structuredClone(record);
			review.leaveCardOut('a');
			review.setName('a', 'New');
			review.sameThing('b', 'a');
			review.sameThing('a', 'b');
			review.markCard('a');
			await review.scan.onCode({ kind: 'barcode', gtin: '4006381333931' } as never);
			expect(record.cards).toEqual(before.cards);
			expect(record.leftOut).toEqual([]);
			expect(toasts).toEqual([]);
			expect(warns[0]).toBe('Card 1 is being added');
			expect(warns).toHaveLength(6);
		});

		it('a card that has its item stays on the list: its photos may still be owed', () => {
			const { review, record, warns } = setup();
			record.cards[0].submit = { item: { id: 'i', name: 'Saw', assetId: null } };
			review.leaveCardOut('a');
			expect(record.cards).toHaveLength(2);
			expect(warns).toEqual(['Card 1 is added already']);
		});
	});

	it('a typed name goes on the card as typed, not from the AI', () => {
		const { review, record } = setup();
		review.setName('a', 'Hand saw');
		expect(record.cards[0].form.fields.name).toEqual({
			value: 'Hand saw',
			source: null,
			pills: [],
		});
	});

	it('Two of them records the pair as different', () => {
		const { review, record } = setup();
		review.keepSeparate('b', 'a');
		expect(record.cards[1].differentFrom).toEqual(['a']);
	});

	describe('Remove on a tile without items', () => {
		afterEach(() => void vi.useRealTimers());

		it('Undo brings the tile back with its photos, which stay stored', () => {
			vi.useFakeTimers();
			const { review, record, toasts, removed } = setup();
			const tile = addTile(record, 'p1');
			tile.number = '001-281';
			addTile(record, 'p2');
			const before = structuredClone(record.tiles);
			review.removeTile(tile.id);
			expect(record.tiles.map((t) => t.photoIds[0])).toEqual(['p2']);
			expect(toasts[0].message).toBe('Removed tile 1.');
			vi.advanceTimersByTime(UNDO_TOAST_MS);
			expect(removed).toEqual([]);
			toasts[0].undo!();
			expect(record.tiles).toEqual(before);
			vi.runAllTimers();
			expect(removed.flat()).toEqual([]);
		});

		it('a second Remove keeps the photos until its own Undo is over', () => {
			vi.useFakeTimers();
			const { review, record, toasts, removed } = setup();
			const { id } = addTile(record, 'p1');
			review.removeTile(id);
			vi.advanceTimersByTime(3000);
			toasts[0].undo!();
			vi.advanceTimersByTime(2000);
			review.removeTile(id);
			vi.advanceTimersByTime(8000);
			expect(removed).toEqual([]);
			toasts[1].undo!();
			vi.runAllTimers();
			expect(record.tiles[0].photoIds).toEqual(['p1']);
			expect(removed).toEqual([]);
		});

		it('the photos go once the Undo is over', () => {
			vi.useFakeTimers();
			const { review, record, removed } = setup();
			review.removeTile(addTile(record, 'p1').id);
			vi.runAllTimers();
			expect(removed).toEqual([['p1']]);
		});

		it('Undo does nothing in a session started since', () => {
			const { review, record, toasts } = setup();
			review.removeTile(addTile(record, 'p1').id);
			record.createdAt = 99;
			toasts[0].undo!();
			expect(record.tiles).toEqual([]);
		});
	});
});
