import { describe, expect, it, vi } from 'vitest';
import type { PrintTarget } from './bulkPrintTags.svelte';
import { ShelfDone, type ReadItem } from './shelfDone.svelte';

const summary = {
	location: { id: 'l', path: 'Garage' },
	added: [
		{ id: 'a', name: 'Saw' },
		{ id: 'b', name: 'Hinge' },
	],
	updated: [{ id: 'u', name: 'Old drill' }],
	tagged: 1,
};

function setup() {
	const server: Record<string, ReadItem> = {
		a: { name: 'Saw', assetId: '000-000', thumbnailId: 'pa' },
		b: { name: 'Hinge', assetId: '000-007', thumbnailId: null },
		u: { name: 'Old drill', assetId: null, thumbnailId: 'pu' },
	};
	const failing = new Set<string>();
	const printed: { targets: PrintTarget[]; count: number }[] = [];
	let settle: (() => void) | undefined;
	const done = new ShelfDone({
		getItem: vi.fn(async (id) => {
			if (failing.has(id)) throw new Error('offline');
			return { ...server[id] };
		}),
		print: async (read, onsettled, count) => {
			settle = () => onsettled([]);
			printed.push({ targets: [...(await read())], count });
		},
	});
	return { done, server, failing, printed, settle: () => settle?.() };
}

describe('ShelfDone', () => {
	it('rows show the summary at once, then what the items carry', async () => {
		const t = setup();
		expect(t.done.rows(summary).map((r) => [r.name, r.assetId, r.updated])).toEqual([
			['Saw', null, false],
			['Hinge', null, false],
			['Old drill', null, true],
		]);
		expect(t.done.untagged(summary)).toEqual([]);
		expect(t.done.tagged(summary)).toBe(1);
		await t.done.load(summary);
		expect(t.done.rows(summary).map((r) => [r.assetId, r.photoId])).toEqual([
			[null, 'pa'],
			['000-007', null],
			[null, 'pu'],
		]);
		expect(t.done.tagged(summary)).toBe(1);
	});

	it('prints exactly the untagged added items, never an updated one', async () => {
		const t = setup();
		await t.done.load(summary);
		expect(t.done.untagged(summary).map((r) => r.id)).toEqual(['a']);
		await t.done.printTags(summary);
		expect(t.printed).toEqual([
			{ targets: [{ id: 'a', name: 'Saw', photoId: 'pa', assetId: '000-000' }], count: 1 },
		]);
	});

	it('with more than one run can print, prints the first 100 and offers the rest again', async () => {
		const t = setup();
		const added = Array.from({ length: 130 }, (_, i) => ({ id: `n${i}`, name: `N${i}` }));
		for (const { id, name } of added) t.server[id] = { name, assetId: null, thumbnailId: null };
		const many = { ...summary, added };
		await t.done.load(many);
		expect(t.done.nextPrint(many)).toHaveLength(100);
		await t.done.printTags(many);
		expect(t.printed[0].count).toBe(100);
		expect(t.printed[0].targets.at(-1)?.id).toBe('n99');
		for (const { id } of t.printed[0].targets) t.server[id].assetId = '000-010';
		await t.done.load(many);
		expect(t.done.nextPrint(many)).toHaveLength(30);
	});

	it('re-reads after a print run, so the offer goes away', async () => {
		const t = setup();
		await t.done.load(summary);
		await t.done.printTags(summary);
		t.server.a.assetId = '000-008';
		t.settle();
		await vi.waitFor(() => expect(t.done.untagged(summary)).toEqual([]));
		expect(t.done.rows(summary)[0].assetId).toBe('000-008');
		expect(t.done.tagged(summary)).toBe(2);
	});

	it('offers no tag for an item it could not read, and Retry reads it', async () => {
		const t = setup();
		t.failing.add('a');
		await t.done.load(summary);
		expect(t.done.unread).toBe(true);
		expect(t.done.untagged(summary)).toEqual([]);
		t.failing.clear();
		await t.done.load(summary);
		expect(t.done.unread).toBe(false);
		expect(t.done.untagged(summary)).toHaveLength(1);
	});
});
