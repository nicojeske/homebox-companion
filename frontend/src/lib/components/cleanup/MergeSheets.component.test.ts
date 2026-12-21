import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), goto: vi.fn() }));

import { MergeRunner } from '$lib/services/mergeRunner.svelte';
import { MergeFlow, type MergeKind } from '$lib/workflows/mergeFlow.svelte';
import { tagSummary } from '$lib/cleanup/merge/plan';
import MergeFlowSheet from './MergeFlowSheet.svelte';
import MergeRunSheet from './MergeRunSheet.svelte';

const kind: MergeKind = {
	noun: 'tag',
	title: 'Merge tags',
	loadCandidates: async () => [
		{ id: 'a', name: 'Cabels' },
		{ id: 'b', name: 'Cables' },
		{ id: 'c', name: 'Garden' },
	],
	loadItems: async (id) =>
		id === 'a'
			? [
					{ id: '1', name: 'One' },
					{ id: '2', name: 'Two' },
				]
			: [{ id: '2', name: 'Two' }],
	summary: tagSummary,
	job: (plan) => ({
		title: 'Merging',
		name: 'Merge',
		rows: plan.items,
		perform: async () => ({ kind: 'done' }),
		finish: async () => {},
		doneText: `Merged into ${plan.finalName}`,
	}),
};

describe('MergeFlowSheet', () => {
	it('walks pick, survivor and summary, then runs', async () => {
		const begin = vi.fn();
		const flow = new MergeFlow(kind, { begin });
		render(MergeFlowSheet, { flow });
		await flow.start();

		const cont = await screen.findByRole('button', { name: 'Continue' });
		expect((cont as HTMLButtonElement).disabled).toBe(true);
		await fireEvent.click(await screen.findByLabelText('Cabels'));
		await fireEvent.click(screen.getByLabelText('Cables'));
		await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

		expect(await screen.findByText('Which tag stays?')).toBeTruthy();
		expect((screen.getByLabelText(/Cabels/) as HTMLInputElement).checked).toBe(true);
		expect((screen.getByLabelText('Final name') as HTMLInputElement).value).toBe('Cabels');
		await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

		expect(
			await screen.findByText(
				"1 item retagged, 1 tag deleted after every item moved. This can't be undone."
			)
		).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Merge 2 tags' }));
		expect(begin).toHaveBeenCalledOnce();
	});
});

describe('MergeRunSheet', () => {
	it('shows what was moved and the done line, with no Undo', async () => {
		const runner = new MergeRunner({ refresh: vi.fn() });
		render(MergeRunSheet, { runner });

		await runner.begin(
			kind.job({
				survivor: { id: 'b', name: 'Cables' },
				merged: [{ id: 'a', name: 'Cabels' }],
				finalName: 'Cables',
				items: [{ id: '1', name: 'One' }],
			})
		);

		expect(await screen.findByText('Merged into Cables')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
		await waitFor(() => expect(runner.open).toBe(false));
	});

	it('offers Retry failed when an item failed', async () => {
		const runner = new MergeRunner({ refresh: vi.fn() });
		render(MergeRunSheet, { runner });
		const job = {
			...kind.job({
				survivor: { id: 'b', name: 'Cables' },
				merged: [],
				finalName: 'Cables',
				items: [{ id: '1', name: 'One' }],
			}),
			perform: async () => ({ kind: 'failed' as const, reason: 'Homebox said no' }),
		};

		await runner.begin(job);

		expect(await screen.findByText('Failed: Homebox said no')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Retry failed' })).toBeTruthy();
	});
});
