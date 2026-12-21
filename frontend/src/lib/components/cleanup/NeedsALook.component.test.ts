import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemProblems } from '$lib/api/items';

const mocks = vi.hoisted(() => ({
	problems: vi.fn(),
	add: vi.fn(),
	remove: vi.fn(),
	move: vi.fn(),
	openRow: vi.fn(),
	toast: vi.fn(),
	refresh: vi.fn(),
	workflow: {
		item: { id: 'i1', name: 'Thing', attachments: [] },
		openRowKey: null,
		stateChanging: false,
	} as {
		item: unknown;
		openRowKey: string | null;
		stateChanging: boolean;
		openRow?: unknown;
		move?: unknown;
	},
}));
vi.mock('$lib/api/items', () => ({ items: { problems: mocks.problems } }));
vi.mock('$lib/api/cleanup', () => ({
	cleanup: { dismissals: { add: mocks.add, remove: mocks.remove } },
}));
vi.mock('$lib/cleanup/counts.svelte', () => ({ cleanupCounts: { refresh: mocks.refresh } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/services/undoableToast', () => ({ undoableToast: vi.fn() }));
vi.mock('$lib/workflows/item-detail.svelte', () => ({ itemDetailWorkflow: mocks.workflow }));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./fixes/PickerStub.svelte')).default,
}));

vi.mock('./compare/CompareView.svelte', async () => ({
	default: (await import('./compare/CompareViewStub.svelte')).default,
}));

import NeedsALook from './NeedsALook.svelte';

const item = { id: 'i1', name: 'Thing', attachments: [] } as never;

function answer(a: Partial<ItemProblems>): void {
	mocks.problems.mockResolvedValue({ problems: [], dismissed: [], ...a });
}

function show(props: Record<string, unknown> = {}) {
	return render(NeedsALook, { item, ...props });
}

beforeEach(() => {
	for (const m of [mocks.problems, mocks.add, mocks.remove, mocks.move, mocks.openRow, mocks.toast])
		m.mockReset();
	mocks.refresh.mockReset().mockResolvedValue(undefined);
	mocks.add.mockResolvedValue({});
	mocks.remove.mockResolvedValue({});
	mocks.move.mockResolvedValue(true);
	mocks.workflow.item = item;
	mocks.workflow.openRowKey = null;
	mocks.workflow.openRow = mocks.openRow;
	mocks.workflow.move = mocks.move;
});

describe('NeedsALook', () => {
	it('is hidden when the item has nothing to look at', async () => {
		answer({});
		const { container } = show();
		await waitFor(() => expect(mocks.problems).toHaveBeenCalledWith('i1'));
		expect(container.querySelector('section')).toBeNull();
	});

	it('lists the open problems with a count, and rings the one you came for', async () => {
		answer({ problems: ['no_photo', 'not_tagged'] });
		const { container } = show({ highlight: 'not_tagged' });

		expect(await screen.findByText('Needs a look · 2')).toBeTruthy();
		expect(container.querySelector('[data-problem="not_tagged"]')?.className).toContain('ring-2');
		expect(container.querySelector('[data-problem="no_photo"]')?.className).not.toContain('ring-2');
		expect(screen.getByRole('button', { name: 'No photo on purpose' })).toBeTruthy();
	});

	it('Vague name: Rename opens the name for editing in the item page', async () => {
		answer({
			problems: ['vague_name'],
			vagueReason: { kind: 'generic', text: 'generic word', sharedWith: 0 },
		});
		show();

		expect(await screen.findByText(/generic word/)).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
		expect(mocks.openRow).toHaveBeenCalledWith('name');
	});

	it('In a catch-all: Move… opens the picker without catch-alls and moves through the workflow', async () => {
		answer({ problems: ['catch_all'], catchAll: { id: 'g', name: 'Garage misc' } });
		show();

		expect(await screen.findByText(/Garage misc/)).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Move…' }));
		expect(screen.getByTestId('picker').dataset.catchAll).toBe('excluded');
		await fireEvent.click(screen.getByRole('button', { name: 'Shelf' }));
		expect(mocks.move).toHaveBeenCalledWith('shelf');
	});

	it('dismisses a problem in place, in the kind words, and tells the host', async () => {
		answer({ problems: ['not_tagged'] });
		const onchange = vi.fn();
		show({ onchange });

		await fireEvent.click(await screen.findByRole('button', { name: "Won't tag this" }));

		expect(mocks.add).toHaveBeenCalledWith([{ kind: 'not_tagged', subject: ['i1'] }]);
		await waitFor(() => expect(screen.queryByText(/Needs a look/)).toBeNull());
		expect(screen.getByRole('button', { name: '1 dismissed' })).toBeTruthy();
		expect(onchange).toHaveBeenCalled();
	});

	it('hands the highlighted problem to the host to dismiss (Cleanup moves on)', async () => {
		answer({ problems: ['not_tagged'] });
		const ondismiss = vi.fn();
		show({ highlight: 'not_tagged', ondismiss });

		await fireEvent.click(await screen.findByRole('button', { name: "Won't tag this" }));
		expect(ondismiss).toHaveBeenCalledOnce();
		expect(mocks.add).not.toHaveBeenCalled();
	});

	it('expands "n dismissed" to a Restore for each', async () => {
		answer({ problems: [], dismissed: ['no_photo'] });
		show();

		await fireEvent.click(await screen.findByRole('button', { name: '1 dismissed' }));
		expect(screen.getByText('No photo')).toBeTruthy();
		mocks.problems.mockResolvedValue({ problems: ['no_photo'], dismissed: [] });
		await fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

		expect(mocks.remove).toHaveBeenCalledWith([{ kind: 'no_photo', subject: ['i1'] }]);
		expect(await screen.findByText('Needs a look · 1')).toBeTruthy();
	});

	it('reads the problems again when the item changes (a fix wrote it)', async () => {
		answer({ problems: ['vague_name'] });
		const view = show();
		await screen.findByText('Needs a look · 1');

		answer({ problems: [] });
		await view.rerender({ item: { id: 'i1', name: 'USB-C cable' } as never });

		await waitFor(() => expect(screen.queryByText(/Needs a look/)).toBeNull());
	});

	describe('Likely duplicate', () => {
		const group = { problems: [], duplicateGroup: ['i1', 'i2', 'i3'] };

		it('shows the row with Compare and Not a duplicate, counted', async () => {
			answer(group);
			show();
			expect(await screen.findByText('Needs a look · 1')).toBeTruthy();
			expect(screen.getByText(/duplicate of 2 other items/)).toBeTruthy();
			expect(screen.getByRole('button', { name: 'Compare' })).toBeTruthy();
			expect(screen.getByRole('button', { name: 'Not a duplicate' })).toBeTruthy();
		});

		it('Compare opens the whole group, this item first', async () => {
			answer({ problems: [], duplicateGroup: ['i2', 'i1', 'i3'] });
			show();
			await fireEvent.click(await screen.findByRole('button', { name: 'Compare' }));
			expect((await screen.findByTestId('compare-stub')).textContent).toBe('i1,i2,i3');
		});

		it("Not a duplicate dismisses this item's pairs", async () => {
			answer(group);
			show();
			mocks.problems.mockResolvedValue({ problems: [], duplicateGroup: [] });
			await fireEvent.click(await screen.findByRole('button', { name: 'Not a duplicate' }));
			expect(mocks.add).toHaveBeenCalledWith([
				{ kind: 'duplicate', subject: ['i1', 'i2'] },
				{ kind: 'duplicate', subject: ['i1', 'i3'] },
			]);
			await waitFor(() => expect(screen.queryByText(/Needs a look/)).toBeNull());
		});

		it('shows nothing for a group of one', async () => {
			answer({ problems: [], duplicateGroup: ['i1'] });
			const { container } = show();
			await waitFor(() => expect(mocks.problems).toHaveBeenCalled());
			expect(container.querySelector('section')).toBeNull();
		});
	});
});
