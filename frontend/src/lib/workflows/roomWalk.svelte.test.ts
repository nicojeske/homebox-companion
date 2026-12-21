import { describe, expect, it, vi } from 'vitest';
import type { ProblemRow } from '$lib/api/cleanup';
import type { ItemProblem } from '$lib/api/items';
import type { WalkCode } from '$lib/scan/walkCode';
import { RoomWalk, type RoomWalkDeps } from './roomWalk.svelte';

const row = (itemId: string, kind: ItemProblem): ProblemRow => ({
	kind,
	itemId,
	name: itemId,
	imageId: null,
	assetId: '',
	path: ['Kitchen'],
	room: { id: 'k', name: 'Kitchen' },
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

function setup(
	opts: {
		code?: WalkCode;
		problems?: ItemProblem[];
		assetId?: string | null;
		check?: { ok: boolean; message: string };
		target?: { name: string; catchAll: { name: string; self: boolean } | null };
	} = {}
) {
	const deps = {
		classify: vi.fn(async () => opts.code ?? { notForTask: null }),
		roomName: vi.fn(async () => 'Kitchen'),
		rows: vi.fn(async (problem: ItemProblem) =>
			problem === 'not_tagged' ? [row('pan', 'not_tagged')] : []
		),
		problems: vi.fn(async (): Promise<ItemProblem[]> => opts.problems ?? ['not_tagged']),
		item: vi.fn(async () => ({
			assetId: opts.assetId === undefined ? null : opts.assetId,
			roomId: 'k',
		})),
		checkAssetId: vi.fn(async () => opts.check ?? { ok: true, message: '' }),
		tag: vi.fn(async () => {}),
		move: vi.fn(async () => {}),
		moveTag: vi.fn(async () => {}),
		target: vi.fn(async () => opts.target ?? { name: 'Shelf', catchAll: null }),
		toast: vi.fn(),
	} satisfies RoomWalkDeps;
	const walk = new RoomWalk(deps);
	return { walk, deps };
}
const scan = (walk: RoomWalk, raw = 'x') =>
	walk.handleCode({ kind: 'asset', assetId: '000-001' }, raw);
const item = (roomId: string | null, itemId = 'pan'): WalkCode => ({
	kind: 'item',
	itemId,
	name: itemId,
	roomId,
});

describe('RoomWalk', () => {
	it('loads the Room name and its three walk lists', async () => {
		const { walk } = setup();
		await walk.start('k');
		expect(walk.name).toBe('Kitchen');
		expect(walk.status).toBe('ready');
		expect(walk.sections.map((s) => [s.kind.id, s.rows.length])).toEqual([
			['notTagged', 1],
			['noPhoto', 0],
			['catchAll', 0],
		]);
	});

	it('brings up an item in this Room', async () => {
		const { walk } = setup({ code: item('k'), problems: ['not_tagged'] });
		await walk.start('k');
		expect(await scan(walk)).toBe(true);
		expect(walk.up?.itemId).toBe('pan');
		expect(walk.nothingToFix).toBe(false);
	});

	it('says Nothing to fix for an item with no open walk problem', async () => {
		const { walk } = setup({ code: item('k'), problems: [] });
		await walk.start('k');
		await scan(walk);
		expect(walk.nothingToFix).toBe(true);
	});

	it('refuses an item of another Room and keeps the one that is up', async () => {
		const { walk } = setup({ code: item('g', 'saw') });
		await walk.start('k');
		const out = await scan(walk);
		expect(out).toEqual({ notForTask: 'saw is not in Kitchen' });
		expect(walk.up).toBeNull();
	});

	it('reads the Room from the item when the scan could not', async () => {
		const { walk, deps } = setup({ code: item(null) });
		await walk.start('k');
		expect(await scan(walk)).toBe(true);
		expect(deps.item).toHaveBeenCalledWith('pan');
	});

	it('tags the item that is up with a spare tag', async () => {
		const { walk, deps } = setup({ code: item('k') });
		await walk.start('k');
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'spare', assetId: '000-004' });
		expect(await scan(walk)).toBe(true);
		expect(deps.tag).toHaveBeenCalledWith('pan', '000-004');
	});

	it('wants an untagged item up first for a spare tag', async () => {
		const { walk, deps } = setup({ code: { kind: 'spare', assetId: '000-004' } });
		await walk.start('k');
		const msg = { notForTask: 'Scan or pick an untagged item first' };
		expect(await scan(walk)).toEqual(msg);
		deps.classify.mockResolvedValue(item('k'));
		deps.item.mockResolvedValue({ assetId: '000-009', roomId: 'k' });
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'spare', assetId: '000-004' });
		expect(await scan(walk)).toEqual(msg);
		expect(deps.tag).not.toHaveBeenCalled();
	});

	it('shows why a tag cannot be used (held by another item)', async () => {
		const { walk, deps } = setup({
			code: item('k'),
			check: { ok: false, message: 'In use by Saw' },
		});
		await walk.start('k');
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'spare', assetId: '000-004' });
		expect(await scan(walk)).toEqual({ notForTask: 'In use by Saw' });
		expect(deps.tag).not.toHaveBeenCalled();
	});

	describe('a tag another item holds, scanned while an untagged item is up', () => {
		const held = (): WalkCode => ({
			kind: 'item',
			itemId: 'saw',
			name: 'Saw',
			roomId: 'k',
			assetId: '000-005',
		});

		it('shows the in-use block and keeps the item that is up', async () => {
			const { walk, deps } = setup({ code: item('k') });
			await walk.start('k');
			await scan(walk);
			deps.classify.mockResolvedValue(held());
			expect(await scan(walk)).toBe(true);
			expect(walk.up?.itemId).toBe('pan');
			expect(walk.inUse).toEqual({ assetId: '000-005', holder: { id: 'saw', name: 'Saw' } });
		});

		it('Move tag here moves the number onto the item that is up', async () => {
			const { walk, deps } = setup({ code: item('k') });
			await walk.start('k');
			await scan(walk);
			deps.classify.mockResolvedValue(held());
			await scan(walk);
			await walk.moveTagHere();
			expect(deps.moveTag).toHaveBeenCalledWith('000-005', 'pan');
			expect(walk.inUse).toBeNull();
		});

		it('brings the holder up when nothing is up, or the item that is up is tagged', async () => {
			const { walk, deps } = setup({ code: held() });
			await walk.start('k');
			await scan(walk);
			expect(walk.up?.itemId).toBe('saw');
			expect(walk.inUse).toBeNull();
			deps.item.mockResolvedValue({ assetId: '000-009', roomId: 'k' });
			deps.classify.mockResolvedValue({
				kind: 'item',
				itemId: 'saw2',
				name: 'Saw 2',
				roomId: 'k',
				assetId: '000-005',
			});
			await scan(walk);
			expect(walk.up?.itemId).toBe('saw2');
		});
	});

	it('moves an item in a catch-all to a scanned location', async () => {
		const { walk, deps } = setup({ code: item('k'), problems: ['catch_all'] });
		await walk.start('k');
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'location', locationId: 'shelf' });
		expect(await scan(walk)).toBe(true);
		expect(deps.move).toHaveBeenCalledWith('pan', 'shelf');
	});

	it('refuses a catch-all as the target', async () => {
		const { walk, deps } = setup({
			code: item('k'),
			problems: ['catch_all'],
			target: { name: 'Garage misc', catchAll: { name: 'Garage misc', self: true } },
		});
		await walk.start('k');
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'location', locationId: 'misc' });
		expect(await scan(walk)).toEqual({ notForTask: 'Garage misc is a catch-all' });
		deps.target.mockResolvedValue({
			name: 'Box',
			catchAll: { name: 'Garage misc', self: false },
		});
		expect(await scan(walk)).toEqual({ notForTask: 'Box is inside the catch-all Garage misc' });
		expect(deps.move).not.toHaveBeenCalled();
	});

	it('asks for an item first, and only moves one that is in a catch-all', async () => {
		const { walk, deps } = setup({ code: { kind: 'location', locationId: 'shelf' } });
		await walk.start('k');
		expect(await scan(walk)).toEqual({ notForTask: 'Scan or pick an item first' });
		deps.classify.mockResolvedValue(item('k'));
		await scan(walk);
		deps.classify.mockResolvedValue({ kind: 'location', locationId: 'shelf' });
		expect(await scan(walk)).toEqual({ notForTask: 'pan is not in a catch-all' });
	});

	it('passes a turned-down code through', async () => {
		const { walk } = setup({ code: { notForTask: 'nope' } });
		await walk.start('k');
		expect(await scan(walk)).toEqual({ notForTask: 'nope' });
	});

	it('picks an item from the list', async () => {
		const { walk } = setup({ problems: ['no_photo'] });
		await walk.start('k');
		await walk.pick('pan', 'Pan');
		expect(walk.up?.itemId).toBe('pan');
	});
});
