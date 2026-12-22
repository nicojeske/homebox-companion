import { describe, expect, it } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';
import type { ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { buildCards, type CardContext } from './cards.svelte';

const tile = (over: Partial<ShelfTileRecord> = {}): ShelfTileRecord => ({
	id: 't1',
	photoIds: ['p1', 'p2'],
	kind: 'one',
	number: null,
	barcode: null,
	analysed: false,
	...over,
});
const ctx = (over: Partial<CardContext> = {}): CardContext => ({
	tile: tile(),
	location: { id: 'loc', path: 'Garage › Shelf 2' },
	lookup: null,
	knownTags: [{ id: 'tg1', name: 'Tools' }],
	defaultTag: null,
	...over,
});
const hit = (title: string, brand: string | null = null): BarcodeLookup => ({
	code: '4006381333931',
	status: 'hit',
	product: { title, brand, image_url: null, category: null },
	cached: true,
	looked_up_at: null,
});

describe('buildCards', () => {
	it('one thing: one card with every photo, the AI fields with the AI chip and the tile location', () => {
		const [card, ...rest] = buildCards(
			[
				{ name: 'Hinge', quantity: 2, description: 'brass' } as never,
				{ name: 'Second answer' } as never,
			],
			ctx()
		);
		expect(rest).toEqual([]);
		expect(card.photoIds).toEqual(['p1', 'p2']);
		expect(card.tileId).toBe('t1');
		expect(card.form.fields.name).toMatchObject({ value: 'Hinge', source: 'ai' });
		expect(card.form.fields.quantity.value).toBe('2');
		expect(card.form.location).toMatchObject({ id: 'loc', path: 'Garage › Shelf 2' });
	});

	it('carries the tile number and barcode, and Move tag here', () => {
		const moveFrom = { id: 'h', name: 'Old', isLocation: false };
		const [card] = buildCards(
			[{ name: 'Pen' } as never],
			ctx({ tile: tile({ number: '001-281', barcode: '4006381333931', moveFrom }) })
		);
		expect(card.form.fields.assetTag.value).toBe('001-281');
		expect(card.form.fields.barcode.value).toBe('4006381333931');
		expect(card.form.moveFrom).toEqual(moveFrom);
	});

	it('the lookup fills what the AI left empty and offers a different name as a pill', () => {
		const [card] = buildCards(
			[{ name: 'Marker' } as never],
			ctx({ lookup: hit('Edding 3000 permanent marker', 'Edding') })
		);
		expect(card.form.fields.name.value).toBe('Marker');
		expect(card.form.fields.name.pills).toEqual([
			{ source: 'lookup', value: 'Edding 3000 permanent marker' },
		]);
		expect(card.form.fields.manufacturer).toMatchObject({ value: 'Edding', source: 'lookup' });
		expect(card.form.lookup?.code).toBe('4006381333931');
	});

	it('AI Tags: existing fill, unknown become offers; the default Tag is added', () => {
		const [card] = buildCards(
			[{ name: 'Saw', tag_ids: ['tg1'], suggested_tags: ['Garden'] } as never],
			ctx({ defaultTag: { id: 'def', name: 'New' } })
		);
		expect(card.form.tags.map((t) => t.id)).toEqual(['tg1', 'def']);
		expect(card.form.aiTagIds).toEqual(['tg1']);
		expect(card.form.tagOffers).toEqual(['Garden']);
	});

	it('several things: a card per item in the AI order, each with the one photo and no tag', () => {
		const cards = buildCards(
			[{ name: 'A' } as never, { name: 'B' } as never],
			ctx({ tile: tile({ kind: 'several', photoIds: ['p1'], number: '001-1' }) })
		);
		expect(cards.map((c) => c.form.fields.name.value)).toEqual(['A', 'B']);
		expect(cards.every((c) => c.photoIds.join() === 'p1')).toBe(true);
		expect(cards[0].form.fields.assetTag.value).toBe('');
		expect(cards[0].id).not.toBe(cards[1].id);
	});

	it('keeps AI custom fields and drops empty ones', () => {
		const [card] = buildCards(
			[{ name: 'X', custom_fields: { Colour: 'red', Size: ' ' } } as never],
			ctx()
		);
		expect(card.customFields).toEqual({ Colour: 'red' });
	});

	it('an empty answer gives no cards', () => {
		expect(buildCards([], ctx())).toEqual([]);
	});
});
