import { beforeEach, describe, expect, it, vi } from 'vitest';

const bulk = vi.hoisted(() => ({
	moveNow: vi.fn(async (_spec: unknown, _targets: { id: string }[]) => {}),
	propose: vi.fn(),
	parents: {} as Record<string, string>,
}));
vi.mock('$lib/services/bulkRunner.svelte', () => ({
	bulkRunner: { running: false, moveNow: bulk.moveNow, propose: bulk.propose },
}));
vi.mock('$lib/services/bulkActions', async (orig) => ({
	...(await orig<typeof import('$lib/services/bulkActions')>()),
	readTarget: async (id: string) => ({
		state: { status: 'home' },
		parentId: bulk.parents[id] ?? 'l',
	}),
}));
import type { PrintTarget } from './bulkPrintTags.svelte';
import type { DoneSummary } from './shelfSubmit.svelte';
import { ShelfDone, type ReadItem } from './shelfDone.svelte';

const base = {
	location: { id: 'l', path: 'Garage' },
	added: [
		{ id: 'a', name: 'Saw', tagged: false },
		{ id: 'b', name: 'Hinge', tagged: true },
	],
	updated: [{ id: 'u', name: 'Old drill' }],
	tagged: 1,
};
// Done notes things on the summary: each test gets its own.
let summary: DoneSummary;
beforeEach(() => (summary = structuredClone(base)));

function setup({ automaticNumbers = false } = {}) {
	const server: Record<string, ReadItem> = {
		a: { name: 'Saw', assetId: '000-000', thumbnailId: 'pa' },
		b: { name: 'Hinge', assetId: '000-007', thumbnailId: null },
		u: { name: 'Old drill', assetId: null, thumbnailId: 'pu' },
	};
	const failing = new Set<string>();
	const printed: { targets: PrintTarget[]; count: number }[] = [];
	let settle: ((ids?: string[]) => void) | undefined;
	const done = new ShelfDone({
		getItem: vi.fn(async (id) => {
			if (failing.has(id)) throw new Error('offline');
			return { ...server[id] };
		}),
		automaticNumbers: () => automaticNumbers,
		print: async (read, onsettled, count) => {
			settle = (ids = []) => onsettled(ids);
			printed.push({ targets: [...(await read())], count });
		},
	});
	return { done, server, failing, printed, settle: (ids?: string[]) => settle?.(ids) };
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
		const added = Array.from({ length: 130 }, (_, i) => ({
			id: `n${i}`,
			name: `N${i}`,
			tagged: false,
		}));
		for (const { id, name } of added) t.server[id] = { name, assetId: null, thumbnailId: null };
		const many = { ...summary, added };
		await t.done.load(many);
		expect(t.done.nextPrint(many)).toHaveLength(100);
		await t.done.printTags(many);
		expect(t.printed[0].count).toBe(100);
		expect(t.printed[0].targets.at(-1)?.id).toBe('n99');
		for (const { id } of t.printed[0].targets) t.server[id].assetId = '000-010';
		t.settle(t.printed[0].targets.map((target) => target.id));
		await t.done.load(many);
		expect(t.done.nextPrint(many)).toHaveLength(30);
	});

	it('does not count a number this session did not give, and replaces an automatic one', async () => {
		const t = setup({ automaticNumbers: true });
		t.server.a.assetId = '000-107';
		const mine = structuredClone(summary);
		await t.done.load(mine);
		expect(t.done.tagged(mine)).toBe(1);
		expect(t.done.untagged(mine).map((r) => r.id)).toEqual(['a']);
		await t.done.printTags(mine);
		expect(t.printed[0].targets[0].assetId).toBeNull();
	});

	it('re-reads after a print run, so the offer goes away', async () => {
		const t = setup();
		const summary = structuredClone(base);
		await t.done.load(summary);
		await t.done.printTags(summary);
		t.server.a.assetId = '000-008';
		t.settle(['a']);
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

describe('Move all to…', () => {
	it('moves the added items and the updated ones that are on this shelf', async () => {
		const { done, server } = setup();
		server.u.parent = { id: 'elsewhere' };
		await done.load(summary);
		expect(done.movable(summary).map((i) => i.id)).toEqual(['a', 'b']);
		server.u.parent = { id: 'l' };
		await done.load(summary);

		await done.moveAll(summary, { id: 'attic', name: 'Attic', path: 'Attic' });

		expect(bulk.moveNow).toHaveBeenCalledOnce();
		const [spec, targets] = bulk.moveNow.mock.calls[0]!;
		expect(spec).toMatchObject({ name: 'Move to Attic' });
		expect(targets.map((t) => t.id)).toEqual(['a', 'b', 'u']);
	});
});

describe('after Move all to… (S16)', () => {
	const attic = { id: 'attic', name: 'Attic', path: 'House › Attic' };

	async function moved() {
		const t = setup();
		const mine = structuredClone(base);
		for (const id of ['a', 'b', 'u']) t.server[id].parent = { id: 'l' };
		await t.done.load(mine);
		await t.done.moveAll(mine, attic);
		const at = async (id: string, ...items: string[]) => {
			for (const item of items) t.server[item].parent = { id };
			await t.done.load(mine);
		};
		return { ...t, mine, at };
	}

	it('names the new shelf once everything is there, and Undo turns it back', async () => {
		const t = await moved();
		expect(t.mine.location).toEqual(base.location);
		await t.at('attic', 'a', 'b', 'u');
		expect(t.mine.location).toEqual({ id: 'attic', path: 'House › Attic' });
		expect(t.done.movable(t.mine).map((i) => i.id)).toEqual(['a', 'b', 'u']);
		await t.at('l', 'a', 'b', 'u');
		expect(t.mine.location).toEqual(base.location);
	});

	it('claims nothing for a partly failed move, and names it after the retry', async () => {
		const t = await moved();
		await t.at('attic', 'a', 'b');
		expect(t.mine.location).toEqual(base.location);
		await t.at('attic', 'u');
		expect(t.mine.location.id).toBe('attic');
	});

	it('leaves the shelf as it is while an item cannot be read', async () => {
		const t = await moved();
		t.failing.add('u');
		await t.at('attic', 'a', 'b', 'u');
		expect(t.mine.location).toEqual(base.location);
	});
});

describe('a tag given after Submit all while the ceiling is missing (G8)', () => {
	it('counts it and never prints over it', async () => {
		const t = setup({ automaticNumbers: true });
		const mine = structuredClone(base);
		await t.done.load(mine);
		t.server.a.assetId = '000-109';
		await t.done.load(mine);
		expect(t.done.untagged(mine)).toEqual([]);
		expect(t.done.rows(mine)[0].assetId).toBe('000-109');
	});

	it('keeps a number put on since the last read when printing', async () => {
		const t = setup({ automaticNumbers: true });
		const mine = structuredClone(base);
		await t.done.load(mine);
		t.server.a.assetId = '000-109';
		await t.done.printTags(mine);
		expect(t.printed[0].targets[0].assetId).toBe('000-109');
	});
});
