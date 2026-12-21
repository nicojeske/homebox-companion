import { describe, expect, it, vi } from 'vitest';
import type { Dismissal } from '$lib/api/cleanup';
import type { ItemProblems } from '$lib/api/items';
import { NeedsALook, type NeedsALookDeps } from './needsALook.svelte';

function setup(first: ItemProblems) {
	let answer = first;
	const toasts: { message: string; run: () => Promise<unknown> }[] = [];
	const deps: NeedsALookDeps = {
		problems: vi.fn(async () => answer),
		dismissals: { add: vi.fn(async () => ({})), remove: vi.fn(async () => ({})) },
		counts: { refresh: vi.fn(async () => undefined) },
		undoToast: (message, undo) => void toasts.push({ message, run: undo.run }),
	};
	const changed = vi.fn();
	const block = new NeedsALook(deps, changed);
	return { block, deps, toasts, changed, answer: (a: ItemProblems) => (answer = a) };
}

const VAGUE: ItemProblems = {
	problems: ['not_tagged', 'vague_name'],
	dismissed: ['catch_all'],
	vagueReason: { kind: 'generic', text: 'generic word', sharedWith: 0 },
};

describe('NeedsALook', () => {
	it('reads the open and the dismissed problems of the item', async () => {
		const { block } = setup(VAGUE);
		await block.load('i1');

		expect(block.open).toEqual(['not_tagged', 'vague_name']);
		expect(block.dismissed).toEqual(['catch_all']);
		expect(block.vagueReason?.text).toBe('generic word');
		expect(block.status).toBe('ready');
	});

	it('shows nothing when the read fails (the page does not depend on it)', async () => {
		const { block, deps } = setup(VAGUE);
		vi.mocked(deps.problems).mockRejectedValue(new Error('down'));
		await block.load('i1');

		expect(block.open).toEqual([]);
		expect(block.status).toBe('error');
	});

	it('drops an answer that arrives after another item was asked for', async () => {
		const { block, deps } = setup(VAGUE);
		let release: (v: ItemProblems) => void = () => undefined;
		vi.mocked(deps.problems).mockReturnValueOnce(new Promise((r) => (release = r)));
		const slow = block.load('old');
		vi.mocked(deps.problems).mockResolvedValueOnce({ problems: ['no_photo'] });
		await block.load('new');
		release(VAGUE);
		await slow;

		expect(block.open).toEqual(['no_photo']);
	});

	it('dismisses one problem at once, tells the caller, and offers Undo', async () => {
		const { block, deps, toasts, changed } = setup(VAGUE);
		await block.load('i1');

		await block.dismiss('not_tagged', 'Hammer');

		const entry: Dismissal = { kind: 'not_tagged', subject: ['i1'] };
		expect(deps.dismissals.add).toHaveBeenCalledWith([entry]);
		expect(block.open).toEqual(['vague_name']);
		expect(block.dismissed).toEqual(['catch_all', 'not_tagged']);
		expect(deps.counts.refresh).toHaveBeenCalled();
		expect(changed).toHaveBeenCalledOnce();
		expect(toasts[0].message).toBe("Won't tag this: Hammer");

		await toasts[0].run();
		expect(deps.dismissals.remove).toHaveBeenCalledWith([entry]);
		expect(changed).toHaveBeenCalledTimes(2);
	});

	it('puts everything back when the server refuses the dismissal', async () => {
		const { block, deps } = setup(VAGUE);
		await block.load('i1');
		vi.mocked(deps.dismissals.add).mockRejectedValue(new Error('no'));

		await expect(block.dismiss('not_tagged', 'Hammer')).rejects.toThrow('no');
		expect(block.open).toEqual(['not_tagged', 'vague_name']);
		expect(block.dismissed).toEqual(['catch_all']);
	});

	it('restores a dismissed problem and reads the item again', async () => {
		const { block, deps, changed, answer } = setup(VAGUE);
		await block.load('i1');
		answer({ problems: ['not_tagged', 'vague_name', 'catch_all'], dismissed: [] });

		await block.restore('catch_all');

		expect(deps.dismissals.remove).toHaveBeenCalledWith([{ kind: 'catch_all', subject: ['i1'] }]);
		expect(block.open).toContain('catch_all');
		expect(block.dismissed).toEqual([]);
		expect(changed).toHaveBeenCalledOnce();
	});

	describe('Likely duplicate', () => {
		const GROUP: ItemProblems = { problems: [], duplicateGroup: ['i1', 'i2', 'i3'] };

		it('reads the group the item is in', async () => {
			const { block } = setup(GROUP);
			await block.load('i1');
			expect(block.duplicateGroup).toEqual(['i1', 'i2', 'i3']);
		});

		it("Not a duplicate dismisses this item's pairs only, with an Undo", async () => {
			const { block, deps, toasts, changed, answer } = setup(GROUP);
			await block.load('i1');
			answer({ problems: [], duplicateGroup: [] });
			await block.notADuplicate('Kabel');

			expect(deps.dismissals.add).toHaveBeenCalledWith([
				{ kind: 'duplicate', subject: ['i1', 'i2'] },
				{ kind: 'duplicate', subject: ['i1', 'i3'] },
			]);
			expect(block.duplicateGroup).toEqual([]);
			expect(changed).toHaveBeenCalled();
			expect(toasts).toHaveLength(1);

			answer(GROUP);
			await toasts[0].run();
			expect(deps.dismissals.remove).toHaveBeenCalledOnce();
			expect(block.duplicateGroup).toEqual(['i1', 'i2', 'i3']);
		});

		it('puts the group back when the server refuses', async () => {
			const { block, deps } = setup(GROUP);
			await block.load('i1');
			vi.mocked(deps.dismissals.add).mockRejectedValue(new Error('no'));
			await expect(block.notADuplicate('Kabel')).rejects.toThrow('no');
			expect(block.duplicateGroup).toEqual(['i1', 'i2', 'i3']);
		});
	});

	it('knows the tag number it shares, and dismisses it by the number', async () => {
		const { block, deps } = setup({
			problems: ['shared_asset_id'],
			sharedAssetId: { assetId: '000-044', count: 3 },
		});
		await block.load('i1');

		expect(block.sharedAssetId).toEqual({ assetId: '000-044', count: 3 });
		await block.dismiss('shared_asset_id', 'Drill');

		expect(deps.dismissals.add).toHaveBeenCalledWith([
			{ kind: 'shared_asset_id', subject: ['000-044'] },
		]);
	});
});
