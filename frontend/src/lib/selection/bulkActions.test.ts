import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	running: false,
	propose: vi.fn(),
	moveNow: vi.fn(),
	start: vi.fn(),
	showToast: vi.fn(),
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: h.showToast }));
vi.mock('$lib/workflows/bulkPrintTags.svelte', () => ({ bulkPrintTags: { start: h.start } }));
vi.mock('$lib/services/bulkRunner.svelte', () => ({
	bulkRunner: {
		get running() {
			return h.running;
		},
		propose: h.propose,
		moveNow: h.moveNow,
	},
}));

import { moveSpec, type BulkTarget } from '$lib/services/bulkActions';
import { BulkActions } from './bulkActions.svelte';
import { Selection } from './selection.svelte';

const item = (id: string) => ({ id, name: `Item ${id}` });

function setup() {
	const selection = new Selection<{ id: string; name: string }>();
	selection.selectAll([item('a'), item('b'), item('c')]);
	const onsettled = vi.fn();
	const reads: string[] = [];
	const bulk = new BulkActions(selection, (i) => ({ id: i.id, name: i.name, photoId: null }), {
		onsettled,
		order: () => order.ids,
		read: async (id) => {
			reads.push(id);
			return fresh[id] ?? null;
		},
	});
	return { selection, onsettled, bulk, reads };
}

/** The screen's current list order, and what the server says now (per id). */
const order = { ids: [] as string[] };
let fresh: Record<string, Partial<BulkTarget>> = {};
beforeEach(() => {
	order.ids = [];
	fresh = {};
	h.propose.mockClear();
	h.start.mockClear();
	h.moveNow.mockClear();
	h.showToast.mockClear();
});

describe('BulkActions', () => {
	it('a run that ends reloads the screen and leaves only the unresolved items selected', async () => {
		const { selection, onsettled, bulk } = setup();
		await bulk.propose(moveSpec({ id: 'garage', name: 'Garage' }));
		const [spec, targets, settled] = h.propose.mock.calls[0];
		expect(spec.kind).toBe('destination');
		expect(targets.map((t: { id: string }) => t.id)).toEqual(['a', 'b', 'c']);
		settled(['b']);
		expect(selection.ids).toEqual(['b']);
		expect(onsettled).toHaveBeenCalledOnce();
	});

	it('Move opens the location picker, and presses are ignored while a run is going', async () => {
		const { bulk } = setup();
		h.running = true;
		await bulk.handle('move');
		expect(bulk.movePicking).toBe(false);
		h.running = false;
		await bulk.handle('move');
		expect(bulk.movePicking).toBe(true);
	});

	it('Lend opens its sheet; Returned and Not gone after all go straight to the runner', async () => {
		const { bulk } = setup();
		await bulk.handle('lend');
		expect(bulk.lendOpen).toBe(true);
		h.propose.mockClear();
		await bulk.handle('returned');
		await bulk.handle('notGone');
		expect(h.propose).toHaveBeenCalledTimes(2);
	});

	it("runs and prints in the screen's list order, not the order the items were ticked", async () => {
		const selection = new Selection<{ id: string; name: string }>();
		for (const id of ['c', 'x', 'a', 'b']) selection.toggle(item(id));
		order.ids = ['a', 'b', 'c', 'd'];
		const bulk = new BulkActions(selection, (i) => ({ id: i.id, name: i.name, photoId: null }), {
			order: () => order.ids,
			read: async () => null,
		});
		await bulk.propose(moveSpec({ id: 'g', name: 'Garage' }));
		// x was ticked under an earlier query: after the rows in view, in tick order
		expect(h.propose.mock.calls[0][1].map((t: { id: string }) => t.id)).toEqual([
			'a',
			'b',
			'c',
			'x',
		]);
	});

	it('re-reads every target before the confirm sheet, so its counts are current', async () => {
		const { bulk, reads } = setup();
		fresh = { b: { state: { status: 'lent' } as never, assetId: '001-009' } };
		await bulk.propose({
			kind: 'delete',
			name: 'Delete',
			past: 'deleted',
			title: 'D',
			verb: 'Delete',
		});
		expect(reads.sort()).toEqual(['a', 'b', 'c']);
		const targets = h.propose.mock.calls[0][1] as BulkTarget[];
		expect(targets.find((t) => t.id === 'b')).toMatchObject({ assetId: '001-009' });
		expect(targets.find((t) => t.id === 'a')?.assetId).toBeUndefined();
	});

	it('a target that cannot be re-read keeps what the screen knew', async () => {
		const { bulk } = setup();
		await bulk.propose(moveSpec({ id: 'g', name: 'Garage' }));
		expect(h.propose.mock.calls[0][1]).toHaveLength(3);
	});

	it('Print tags numbers from the current asset ID, never from the ticked snapshot', async () => {
		const { bulk } = setup();
		// printed a moment ago: the selection still holds the old, untagged hit
		fresh = { a: { assetId: '001-040' } };
		await bulk.handle('print');
		const printed = (await h.start.mock.calls[0][0]()) as { id: string; assetId: string | null }[];
		expect(printed.find((t) => t.id === 'a')?.assetId).toBe('001-040');
	});

	it('items that were printed leave the selection; the others stay', async () => {
		const { bulk, selection, onsettled } = setup();
		await bulk.handle('print');
		const settled = h.start.mock.calls[0][1] as (printed: string[]) => void;
		settled(['a', 'c']);
		expect(selection.ids).toEqual(['b']);
		expect(onsettled).toHaveBeenCalledOnce();
	});

	it('starts Print tags in the click, before the items are re-read', async () => {
		const { bulk, selection } = setup();
		let resolveRead!: () => void;
		const slow = new Promise<null>((r) => (resolveRead = () => r(null)));
		const slowBulk = new BulkActions(
			selection,
			(i) => ({ id: i.id, name: i.name, photoId: null }),
			{
				read: () => slow,
			}
		);
		void bulk;
		const pressed = slowBulk.handle('print');
		expect(h.start).toHaveBeenCalledOnce();
		expect(h.start.mock.calls[0][2]).toBe(3);
		await pressed;
		const targets = h.start.mock.calls[0][0]();
		resolveRead();
		expect(await targets).toHaveLength(3);
	});

	describe('Move', () => {
		const garage = moveSpec({ id: 'garage', name: 'Garage' });
		const at = (parentId: string): Partial<BulkTarget> => ({
			state: { status: 'home', loan: null },
			parentId,
		});

		it('starts at once when nothing is unusual and ends select mode when all went', async () => {
			const { bulk, selection, onsettled } = setup();
			fresh = { a: at('attic'), b: at('attic'), c: at('garage') };
			await bulk.propose(garage);
			expect(h.propose).not.toHaveBeenCalled();
			const [, targets, settled] = h.moveNow.mock.calls[0];
			expect(targets).toHaveLength(3);
			settled([]);
			expect(onsettled).toHaveBeenCalledOnce();
			expect(selection.active).toBe(false);
		});

		it('keeps the failed items selected', async () => {
			const { bulk, selection } = setup();
			fresh = { a: at('attic'), b: at('attic'), c: at('attic') };
			await bulk.propose(garage);
			h.moveNow.mock.calls[0][2](['b']);
			expect(selection.ids).toEqual(['b']);
			expect(selection.active).toBe(true);
		});

		it('asks first when an item could not be re-read', async () => {
			const { bulk } = setup();
			fresh = { a: at('attic'), b: at('attic') };
			await bulk.propose(garage);
			expect(h.moveNow).not.toHaveBeenCalled();
			expect(h.propose).toHaveBeenCalledOnce();
		});

		it('writes nothing and says so when everything is already there', async () => {
			const { bulk, selection } = setup();
			fresh = { a: at('garage'), b: at('garage'), c: at('garage') };
			await bulk.propose(garage);
			expect(h.propose).not.toHaveBeenCalled();
			expect(h.moveNow).not.toHaveBeenCalled();
			expect(h.showToast).toHaveBeenCalledWith('3 already in Garage', 'info');
			expect(selection.active).toBe(false);
		});
	});

	it('select mode ends after a run with a result sheet once nothing is unresolved (M20)', async () => {
		const { selection, bulk } = setup();
		await bulk.propose(moveSpec({ id: 'garage', name: 'Garage' }));
		h.propose.mock.calls[0][2](['b']);
		expect(selection.active).toBe(true);
		h.propose.mock.calls[0][2]([]);
		expect(selection.active).toBe(false);
	});

	it('printing every ticked item ends select mode too', async () => {
		const { selection, bulk } = setup();
		await bulk.handle('print');
		h.start.mock.calls[0][1](['a', 'b', 'c']);
		expect(selection.active).toBe(false);
	});
});
