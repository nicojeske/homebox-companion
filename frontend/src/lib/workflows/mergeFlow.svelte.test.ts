import { describe, expect, it, vi } from 'vitest';
import type { MergeJob } from '$lib/services/mergeRunner.svelte';
import { MergeFlow, type MergeKind } from './mergeFlow.svelte';

const item = (id: string) => ({ id, name: `Item ${id}` });
const ITEMS: Record<string, Array<{ id: string; name: string }>> = {
	a: [item('1')],
	b: [item('1'), item('2'), item('3')],
	c: [],
};

function setup(overrides: Partial<MergeKind> = {}) {
	const begin = vi.fn();
	const kind: MergeKind = {
		noun: 'tag',
		title: 'Merge tags',
		loadCandidates: async () => [
			{ id: 'a', name: 'Cabels' },
			{ id: 'b', name: 'Cables' },
			{ id: 'c', name: 'Kabel' },
			{ id: 'd', name: 'Garden' },
		],
		loadItems: async (id) => ITEMS[id] ?? [],
		summary: (plan) => `${plan.items.length} moving into ${plan.finalName}`,
		job: (plan) => ({ name: `into ${plan.finalName}` }) as MergeJob,
		...overrides,
	};
	return { flow: new MergeFlow(kind, { begin }), begin };
}

describe('MergeFlow', () => {
	it('starts on the pick step with the preselected ones ticked', async () => {
		const { flow } = setup();

		await flow.start(['a', 'b']);

		expect(flow.open).toBe(true);
		expect(flow.step).toBe('pick');
		expect(flow.pickedIds).toEqual(['a', 'b']);
		expect(flow.canContinue).toBe(true);
	});

	it('needs two picks, and search narrows the list', async () => {
		const { flow } = setup();
		await flow.start(['a']);

		expect(flow.canContinue).toBe(false);
		flow.query = ' cab ';
		expect(flow.visible.map((c) => c.id)).toEqual(['a', 'b']);
		flow.toggle('b');
		expect(flow.canContinue).toBe(true);
		flow.toggle('b');
		expect(flow.pickedIds).toEqual(['a']);
	});

	it('pre-picks the survivor with the most items and its name as the final name', async () => {
		const { flow } = setup();
		await flow.start(['a', 'b', 'c']);

		await flow.next();

		expect(flow.step).toBe('survivor');
		expect(flow.survivorId).toBe('b');
		expect(flow.finalName).toBe('Cables');
		expect(flow.counts).toEqual({ a: 1, b: 3, c: 0 });
	});

	it('choosing another survivor carries its name over until the name was edited', async () => {
		const { flow } = setup();
		await flow.start(['a', 'b']);
		await flow.next();

		flow.chooseSurvivor('a');
		expect(flow.finalName).toBe('Cabels');

		flow.setFinalName('Cable box');
		flow.chooseSurvivor('b');
		expect(flow.finalName).toBe('Cable box');
	});

	it('+ Add another goes back to picking and keeps the picks', async () => {
		const { flow } = setup();
		await flow.start(['a', 'b']);
		await flow.next();

		flow.addAnother();
		expect(flow.step).toBe('pick');
		flow.toggle('c');
		await flow.next();

		expect(flow.pickedIds).toEqual(['a', 'b', 'c']);
		expect(flow.survivorId).toBe('b');
	});

	it('the summary says what moves and the button hands the job to the runner and closes', async () => {
		const { flow, begin } = setup();
		await flow.start(['a', 'b']);
		await flow.next();
		flow.setFinalName(' Cables  2 ');

		await flow.next();

		expect(flow.step).toBe('summary');
		expect(flow.summary).toBe('1 moving into Cables 2');
		flow.run();
		expect(begin).toHaveBeenCalledOnce();
		expect(begin.mock.calls[0][0].name).toBe('into Cables 2');
		expect(flow.open).toBe(false);
	});

	it('a kind can refuse a pick and the flow says why', async () => {
		const { flow } = setup({ refuse: (c) => (c.id === 'd' ? 'Garden is a Room' : null) });
		await flow.start(['a']);

		expect(flow.refusal('d')).toBe('Garden is a Room');
		flow.toggle('d');
		expect(flow.pickedIds).toEqual(['a']);
	});

	it('keeps the failure and stays on the step when reading the items fails', async () => {
		const { flow } = setup({
			loadItems: async () => {
				throw new Error('Homebox is down');
			},
		});
		await flow.start(['a', 'b']);

		await flow.next();

		expect(flow.step).toBe('pick');
		expect(flow.error).toBe('Homebox is down');
	});

	it('Back goes one step back and close resets', async () => {
		const { flow } = setup();
		await flow.start(['a', 'b']);
		await flow.next();
		await flow.next();

		flow.back();
		expect(flow.step).toBe('survivor');
		flow.back();
		expect(flow.step).toBe('pick');
		flow.close();
		expect(flow.open).toBe(false);
	});
});
