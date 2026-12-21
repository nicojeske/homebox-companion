import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemDetail } from '$lib/types';
import type { KeepResult, KeepStep, KeepStepResult } from '$lib/api/cleanup';
import { Compare, type CompareDeps } from './compare.svelte';

const item = (id: string, over: Partial<ItemDetail> = {}) =>
	({
		id,
		name: `Kabel ${id}`,
		description: null,
		assetId: null,
		manufacturer: null,
		modelNumber: null,
		serialNumber: null,
		notes: null,
		parent: { id: 'loc', name: 'Garage' },
		tags: [],
		fields: [],
		attachments: [],
		...over,
	}) as unknown as ItemDetail;

const step = (
	name: KeepStep,
	status: KeepStepResult['status'],
	over: Partial<KeepStepResult> = {}
) => ({ step: name, status, detail: '', copied: [], ...over }) as KeepStepResult;
const ok = (): KeepResult => ({
	ok: true,
	steps: (['attachments', 'asset_ids', 'write', 'delete'] as KeepStep[]).map((n) =>
		step(n, 'done')
	),
});

let deps: CompareDeps;
let toasts: { message: string; undo: () => Promise<unknown> }[];
const onchange = vi.fn();

function make(items: ItemDetail[]): Compare {
	deps = {
		get: vi.fn(async (id: string) => items.find((i) => i.id === id) as ItemDetail),
		dismissals: { add: vi.fn(async () => ({})), remove: vi.fn(async () => ({})) },
		counts: { refresh: vi.fn(async () => {}) },
		keep: vi.fn(async () => ok()),
		afterKeep: vi.fn(),
		undoToast: (message, undo) => void toasts.push({ message, undo: undo.run }),
	};
	return new Compare(deps, onchange);
}

beforeEach(() => {
	toasts = [];
	onchange.mockReset();
});

const five = () => ['a', 'b', 'c', 'd', 'e'].map((id) => item(id, { name: 'USB-C Kabel' }));

describe('Compare', () => {
	it('loads one column per item, in the order given', async () => {
		const c = make(five());
		await c.load(['c', 'a', 'b']);
		expect(c.columns.map((i) => i.id)).toEqual(['c', 'a', 'b']);
		expect(c.status).toBe('ready');
	});

	it('reports an error when an item cannot be read', async () => {
		const c = make([]);
		(deps.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('x'));
		await c.load(['a', 'b']);
		expect(c.status).toBe('error');
	});

	it('Not this one on one of five leaves four and dismisses its four pairs', async () => {
		const c = make(five());
		await c.load(['a', 'b', 'c', 'd', 'e']);
		await c.notThisOne('c');
		expect(c.columns.map((i) => i.id)).toEqual(['a', 'b', 'd', 'e']);
		expect(deps.dismissals.add).toHaveBeenCalledWith([
			{ kind: 'duplicate', subject: ['c', 'a'] },
			{ kind: 'duplicate', subject: ['c', 'b'] },
			{ kind: 'duplicate', subject: ['c', 'd'] },
			{ kind: 'duplicate', subject: ['c', 'e'] },
		]);
		expect(onchange).toHaveBeenCalled();
	});

	it('Undo of Not this one puts the column back where it was', async () => {
		const c = make(five());
		await c.load(['a', 'b', 'c', 'd', 'e']);
		await c.notThisOne('c');
		await toasts[0].undo();
		expect(deps.dismissals.remove).toHaveBeenCalledOnce();
		expect(c.columns.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
	});

	it('puts everything back when the server refuses Not this one', async () => {
		const c = make(five());
		await c.load(['a', 'b', 'c']);
		(deps.dismissals.add as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('no'));
		await expect(c.notThisOne('b')).rejects.toThrow('no');
		expect(c.columns).toHaveLength(3);
	});

	it('drops the keep and takes that depended on the removed column', async () => {
		const c = make(five());
		await c.load(['a', 'b', 'c']);
		c.keep('a');
		c.toggleTake('notes', 'c');
		await c.notThisOne('c');
		expect(c.takes).toEqual({});
		await c.notThisOne('a');
		expect(c.keptId).toBeNull();
	});

	it('Not duplicates dismisses every pair of the group, with an Undo', async () => {
		const c = make(five());
		await c.load(['a', 'b', 'c']);
		await c.notDuplicates();
		expect(deps.dismissals.add).toHaveBeenCalledWith([
			{ kind: 'duplicate', subject: ['a', 'b'] },
			{ kind: 'duplicate', subject: ['a', 'c'] },
			{ kind: 'duplicate', subject: ['b', 'c'] },
		]);
		expect(toasts).toHaveLength(1);
	});

	it('Keep this one computes the plan; marking a value takes it, marking again unmarks', async () => {
		const c = make([
			item('a', { notes: 'mine' }),
			item('b'),
			item('c', { notes: 'sea', manufacturer: 'Anker' }),
		]);
		await c.load(['a', 'b', 'c']);
		expect(c.plan).toBeNull();
		c.keep('a');
		c.toggleTake('notes', 'c');
		expect(c.plan?.takes.map((t) => [t.key, t.fromId])).toEqual([['notes', 'c']]);
		expect(c.plan?.fills.map((f) => f.key)).toEqual(['manufacturer']);
		c.toggleTake('notes', 'c');
		expect(c.plan?.takes).toEqual([]);
	});

	it('cannot take before a column is kept, nor from the kept column', async () => {
		const c = make([item('a', { notes: 'x' }), item('b', { notes: 'y' })]);
		await c.load(['a', 'b']);
		c.toggleTake('notes', 'b');
		expect(c.takes).toEqual({});
		c.keep('a');
		c.toggleTake('notes', 'a');
		expect(c.takes).toEqual({});
	});

	it('changing the kept column clears the takes and the asset choice', async () => {
		const c = make([item('a', { notes: 'x' }), item('b', { notes: 'y' })]);
		await c.load(['a', 'b']);
		c.keep('a');
		c.toggleTake('notes', 'b');
		c.chooseAsset('b');
		c.keep('b');
		expect(c.takes).toEqual({});
		expect(c.assetFrom).toBeNull();
	});

	it('names its columns for the summary', async () => {
		const c = make([item('a', { name: 'A' }), item('b', { name: 'B' })]);
		await c.load(['a', 'b']);
		expect(c.names).toEqual({ a: 'A', b: 'B' });
	});

	it('tells columns of the same name apart in the summary', async () => {
		const c = make([
			item('a', { name: 'USB-C Kabel' }),
			item('b', { name: 'USB-C Kabel' }),
			item('c', { name: 'Drill' }),
		]);
		await c.load(['a', 'b', 'c']);
		expect(c.names).toEqual({
			a: 'USB-C Kabel (column 1)',
			b: 'USB-C Kabel (column 2)',
			c: 'Drill',
		});
	});

	describe('keep', () => {
		async function ready(): Promise<Compare> {
			const c = make([
				item('a', { notes: 'mine', attachments: [] }),
				item('b', {
					manufacturer: 'Anker',
					attachments: [
						{
							id: 'b1',
							title: 'x.jpg',
							type: 'photo',
							primary: true,
							mimeType: 'image/jpeg',
							createdAt: '',
						},
					],
				}),
			] as ItemDetail[]);
			await c.load(['a', 'b']);
			c.keep('a');
			return c;
		}

		it('writes the plan once, refreshes the screens and tells the host', async () => {
			const c = await ready();
			expect(await c.runKeep()).toBe(true);
			expect(deps.keep).toHaveBeenCalledOnce();
			expect(vi.mocked(deps.keep).mock.calls[0][0]).toMatchObject({
				keptId: 'a',
				deleteIds: ['b'],
				fills: [{ key: 'manufacturer', value: 'Anker' }],
				attachments: [{ fromId: 'b', attachmentId: 'b1' }],
				done: [],
			});
			expect(deps.afterKeep).toHaveBeenCalledOnce();
			expect(onchange).toHaveBeenCalled();
			expect(c.busy).toBe(false);
		});

		it('keeps the failed step and a Retry sends the done steps and the copied attachments back', async () => {
			const c = await ready();
			vi.mocked(deps.keep).mockResolvedValueOnce({
				ok: false,
				steps: [
					step('attachments', 'done', { copied: ['b1'] }),
					step('asset_ids', 'failed', { detail: 'Homebox is busy' }),
					step('write', 'skipped'),
					step('delete', 'skipped'),
				],
			});
			expect(await c.runKeep()).toBe(false);
			expect(c.failure).toEqual({ step: 'asset_ids', detail: 'Homebox is busy' });
			expect(deps.afterKeep).not.toHaveBeenCalled();

			expect(await c.runKeep()).toBe(true);
			expect(vi.mocked(deps.keep).mock.calls[1][0]).toMatchObject({
				done: ['attachments'],
				copied: ['b1'],
			});
			expect(c.failure).toBeNull();
		});

		it('starts over when the plan changes after a failure', async () => {
			const c = await ready();
			vi.mocked(deps.keep).mockResolvedValueOnce({
				ok: false,
				steps: [
					step('attachments', 'failed', { detail: 'x', copied: ['b1'] }),
					step('asset_ids', 'skipped'),
					step('write', 'skipped'),
					step('delete', 'skipped'),
				],
			});
			await c.runKeep();
			c.toggleTake('notes', 'b');
			expect(c.failure).toBeNull();
		});

		it('a call that does not reach the server is a failure of the whole keep', async () => {
			const c = await ready();
			vi.mocked(deps.keep).mockRejectedValueOnce(new Error('offline'));
			await expect(c.runKeep()).rejects.toThrow('offline');
			expect(c.busy).toBe(false);
		});
	});
});
