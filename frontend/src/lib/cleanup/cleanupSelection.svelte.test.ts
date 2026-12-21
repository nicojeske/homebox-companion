import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ propose: vi.fn(), start: vi.fn() }));
vi.mock('$lib/workflows/bulkPrintTags.svelte', () => ({ bulkPrintTags: { start: h.start } }));
vi.mock('$lib/services/bulkRunner.svelte', () => ({
	bulkRunner: { running: false, propose: h.propose },
}));

import type { ProblemRow } from '$lib/api/cleanup';
import { kindById } from './kinds';
import { CleanupSelection } from './cleanupSelection.svelte';

const row = (itemId: string, assetId = ''): ProblemRow => ({
	kind: 'not_tagged',
	itemId,
	name: `Thing ${itemId}`,
	imageId: null,
	assetId,
	path: ['Kitchen'],
	room: { id: 'k', name: 'Kitchen' },
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

const KITCHEN = [row('a'), row('b'), row('c')];

function setup(kindId: Parameters<typeof kindById>[0] = 'notTagged') {
	const page = {
		kind: kindById(kindId),
		orderedIds: KITCHEN.map((r) => r.itemId),
		reload: vi.fn(async () => undefined),
	};
	return { page, sel: new CleanupSelection(page) };
}

beforeEach(() => {
	h.propose.mockClear();
	h.start.mockClear();
});

describe('CleanupSelection', () => {
	it("names the Dismiss action with the list's kind", () => {
		expect(setup('notTagged').sel.dismissLabel).toBe("Dismiss · Won't tag this");
		expect(setup('vague').sel.dismissLabel).toBe('Dismiss · Name is fine');
	});

	it('Select all ticks one Room group and Clear all unticks only it', () => {
		const { sel } = setup();
		sel.selection.selectAll([{ ...row('z'), id: 'z' }]);
		sel.selectGroup(KITCHEN);
		expect(sel.selection.ids).toEqual(['z', 'a', 'b', 'c']);
		expect(sel.groupTicked(KITCHEN)).toBe(true);
		sel.clearGroup(KITCHEN);
		expect(sel.selection.ids).toEqual(['z']);
	});

	it("Dismiss proposes the kind's dismissal for the ticked rows in list order", async () => {
		const { sel } = setup();
		sel.toggle(KITCHEN[2]);
		sel.toggle(KITCHEN[0]);
		await sel.bulk.handle('dismiss');
		const [spec, targets] = h.propose.mock.calls[0];
		expect(spec).toMatchObject({ kind: 'dismiss', problem: 'not_tagged' });
		expect(targets.map((t: { id: string }) => t.id)).toEqual(['a', 'c']);
	});

	it('Print tags prints the ticked rows in the list order', () => {
		const { sel } = setup();
		sel.selectGroup(KITCHEN);
		void sel.bulk.handle('print');
		expect(h.start).toHaveBeenCalledTimes(1);
		const [targets] = h.start.mock.calls[0];
		return targets.then((t: { id: string }[]) =>
			expect(t.map((x) => x.id)).toEqual(['a', 'b', 'c'])
		);
	});
});
