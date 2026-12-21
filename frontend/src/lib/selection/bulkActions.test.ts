import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ running: false, propose: vi.fn() }));
vi.mock('$lib/services/bulkRunner.svelte', () => ({
	bulkRunner: {
		get running() {
			return h.running;
		},
		propose: h.propose,
	},
}));

import { BulkActions } from './bulkActions.svelte';
import { Selection } from './selection.svelte';

const item = (id: string) => ({ id, name: `Item ${id}` });

function setup() {
	const selection = new Selection<{ id: string; name: string }>();
	selection.selectAll([item('a'), item('b'), item('c')]);
	const onsettled = vi.fn();
	const bulk = new BulkActions(
		selection,
		(i) => ({ id: i.id, name: i.name, photoId: null }),
		onsettled
	);
	return { selection, onsettled, bulk };
}

describe('BulkActions', () => {
	it('a run that ends reloads the screen and leaves only the unresolved items selected', () => {
		const { selection, onsettled, bulk } = setup();
		bulk.proposeMove({ id: 'garage', name: 'Garage' });
		const [spec, targets, settled] = h.propose.mock.calls[0];
		expect(spec.kind).toBe('destination');
		expect(targets.map((t: { id: string }) => t.id)).toEqual(['a', 'b', 'c']);
		settled(['b']);
		expect(selection.ids).toEqual(['b']);
		expect(onsettled).toHaveBeenCalledOnce();
	});

	it('Move opens the location picker, and presses are ignored while a run is going', () => {
		const { bulk } = setup();
		h.running = true;
		bulk.handle('move');
		expect(bulk.movePicking).toBe(false);
		h.running = false;
		bulk.handle('move');
		expect(bulk.movePicking).toBe(true);
	});

	it('Lend opens its sheet; Returned and Not gone after all go straight to the runner', () => {
		const { bulk } = setup();
		bulk.handle('lend');
		expect(bulk.lendOpen).toBe(true);
		h.propose.mockClear();
		bulk.handle('returned');
		bulk.handle('notGone');
		expect(h.propose).toHaveBeenCalledTimes(2);
	});
});
