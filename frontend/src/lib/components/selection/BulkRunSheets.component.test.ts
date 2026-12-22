import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ undoState: vi.fn() }));
vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), goto: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { undoState: mocks.undoState } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));

import { moveSpec } from '$lib/services/bulkActions';
import { BulkRunner } from '$lib/services/bulkRunner.svelte';
import { UndoStore } from '$lib/services/undoStore.svelte';
import BulkRunSheets from './BulkRunSheets.svelte';

const spec = moveSpec({ id: 'garage', name: 'Garage' });
const targets = ['a', 'b', 'c'].map((id) => ({
	id,
	name: `Item ${id}`,
	photoId: null,
	state: { status: id === 'a' ? 'lent' : 'home', loan: null } as const,
	parentId: 'attic',
}));

let runner: BulkRunner;

beforeEach(async () => {
	globalThis.indexedDB = new IDBFactory();
	mocks.undoState.mockReset().mockResolvedValue({});
	const store = new UndoStore();
	await store.load();
	runner = new BulkRunner({
		store,
		refresh: () => {},
		perform: () => async (id) =>
			id === 'c'
				? { kind: 'failed', reason: 'Network down' }
				: {
						kind: 'done',
						highlight: false,
						label: 'moved',
						snapshot: { before: { fields: {}, entity: {} }, after: { fields: {}, entity: {} } },
						state: { status: 'home', loan: null },
						name: `Item ${id}`,
						photoId: null,
					},
	});
});

describe('BulkRunSheets', () => {
	it('a Move with nothing unusual leaves no sheet; with a failure the result sheet stays', async () => {
		render(BulkRunSheets, { runner });
		await runner.moveNow(spec, targets.slice(0, 2));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		await runner.moveNow(spec, targets);
		await screen.findByText('Failed: Network down');
		expect(screen.getByRole('button', { name: 'Retry failed' })).toBeTruthy();
	});

	it('confirms first, then shows counts, the failed item with its reason, and Retry failed / Undo / Done', async () => {
		const write = vi.spyOn(runner, 'confirm');
		render(BulkRunSheets, { runner });
		runner.propose(spec, targets);

		await screen.findByText('3 items → Garage');
		expect(screen.getByText('1 is lent out: its loan ends.')).toBeTruthy();
		expect(runner.run).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Move 3' }));
		expect(write).toHaveBeenCalled();

		await screen.findByText('Failed: Network down');
		expect(screen.getByText('Item c')).toBeTruthy();
		for (const name of ['Retry failed', 'Undo', 'Done']) {
			expect(screen.getByRole('button', { name })).toBeTruthy();
		}
	});

	it('Undo writes every done item back and Done closes the sheet', async () => {
		render(BulkRunSheets, { runner });
		runner.propose(spec, targets);
		await fireEvent.click(await screen.findByRole('button', { name: 'Move 3' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));

		await waitFor(() => expect(mocks.undoState).toHaveBeenCalledTimes(2));
		await fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
		await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).toBeNull());
	});
});
