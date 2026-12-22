import { describe, expect, it, vi } from 'vitest';
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { newTile, setTileResult } from '$lib/shelf/tiles';
import { ShelfTilePrintTag, type ShelfTilePrintTagDeps } from './shelfTilePrintTag.svelte';
import { TagPrintError, type TagPair } from './tagPrint.svelte';

function setup(overrides: Partial<ShelfTilePrintTagDeps> = {}) {
	const record = {
		tiles: [newTile('a', 'p1'), newTile('b', 'p2'), { ...newTile('c', 'p3'), kind: 'several' }],
	} as ShelfSessionRecord;
	const toasts: { message: string; action?: unknown }[] = [];
	const fail = vi.fn();
	const deps: ShelfTilePrintTagDeps = {
		record: () => record,
		update: (fn) => fn(record),
		reserve: vi.fn(async () => [1281, 1282]),
		print: vi.fn(async (pairs) => ({ pairs: await pairs })),
		reprintLastAction: () => ({ label: 'Reprint last', run: () => {} }),
		notify: (message, action) => toasts.push({ message, action }),
		fail,
		...overrides,
	};
	return { record, deps, toasts, fail, tag: new ShelfTilePrintTag(deps) };
}

describe('a tile that changed while its tag printed', () => {
	/** Prints for tile b; `meanwhile` happens before the printer is done. */
	async function printWhile(meanwhile: (record: ShelfSessionRecord) => void) {
		const t = setup({
			print: vi.fn(async (pairs) => {
				const done = await pairs;
				meanwhile(t.record);
				return { pairs: done };
			}),
		});
		t.record.cards = [];
		t.record.leftOut = [];
		t.record.marks = { tile: null, card: null };
		return { ...t, printed: await t.tag.print('b') };
	}
	const read = (record: ShelfSessionRecord, submit?: ShelfCardRecord['submit']) => {
		const fields = { assetTag: { value: '', source: null, pills: [] } };
		const card = { id: 'card-b', tileId: 'b', photoIds: [], form: { fields }, submit };
		setTileResult(record, 'b', { cards: [card as never] });
	};

	it('a tile read meanwhile: the number goes on its card', async () => {
		const { record, toasts, printed } = await printWhile((r) => read(r));
		expect(printed).toBe(true);
		expect(record.cards[0].form.fields.assetTag.value).toBe('001-281');
		expect(toasts[0].message).toBe('Printed 001-281 for card 1 · spare 001-282');
	});

	it.each([
		['the tile was removed', (r: ShelfSessionRecord) => void (r.tiles = [])],
		['its card is an item already', (r: ShelfSessionRecord) => read(r, { item: {} as never })],
		['the card was left out', (r: ShelfSessionRecord) => (read(r), void (r.cards = []))],
		[
			'another tag was scanned on it',
			(r: ShelfSessionRecord) => void (r.tiles[1].number = '000-001'),
		],
	])('%s: says both tags are spares', async (_name, meanwhile) => {
		const { toasts, printed } = await printWhile(meanwhile);
		expect(printed).toBe(false);
		expect(toasts[0].message).toBe('Printed 001-281 and 001-282 · both spare');
	});
});

describe('Print tag on a tile', () => {
	it('numbers tile 2 and names the spare in the toast with Reprint last', async () => {
		const { record, tag, toasts, deps } = setup();
		expect(await tag.print('b')).toBe(true);
		expect(deps.reserve).toHaveBeenCalledWith(2);
		expect(record.tiles[1].number).toBe('001-281');
		expect(record.tiles[0].number).toBeNull();
		expect(toasts[0].message).toBe('Printed 001-281 for tile 2 · spare 001-282');
		expect(toasts[0].action).toMatchObject({ label: 'Reprint last' });
	});

	it('is hidden once numbered and on several-things tiles', async () => {
		const { tag } = setup();
		expect(tag.visible('a')).toBe(true);
		expect(tag.visible('c')).toBe(false);
		await tag.print('a');
		expect(tag.visible('a')).toBe(false);
	});

	it('does nothing for a numbered or several-things tile', async () => {
		const { tag, deps } = setup();
		expect(await tag.print('c')).toBe(false);
		await tag.print('a');
		expect(await tag.print('a')).toBe(false);
		expect(deps.reserve).toHaveBeenCalledTimes(1);
	});

	it('leaves the tile alone when printing fails', async () => {
		const { record, tag, fail } = setup({
			print: vi.fn(async () => {
				throw new TagPrintError('x', 'prepare', [[1281, 1282]] as TagPair[], 0);
			}),
		});
		expect(await tag.print('a')).toBe(false);
		expect(record.tiles[0].number).toBeNull();
		expect(tag.printingTile).toBeNull();
		expect(fail).not.toHaveBeenCalled();
	});

	it('toasts a plain failure', async () => {
		const { tag, fail } = setup({ print: vi.fn(async () => Promise.reject(new Error('x'))) });
		expect(await tag.print('a')).toBe(false);
		expect(fail).toHaveBeenCalledWith('Printing failed');
	});
});
