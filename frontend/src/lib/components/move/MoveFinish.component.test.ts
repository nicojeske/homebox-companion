import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { LogRow, MoveTask } from '$lib/workflows/moveTask.svelte';
import MoveFinish from './MoveFinish.svelte';

const row: LogRow = {
	key: 'r1',
	itemId: 'i1',
	name: 'Drill',
	photoId: null,
	destination: 'Garage',
	kind: 'location',
	origin: 'Shed',
	inside: 0,
	repeat: null,
	status: 'done',
	label: 'moved',
	highlight: false,
	reason: '',
	retired: false,
	final: false,
	undone: false,
	changedAgain: false,
	canUndo: true,
	canRetry: false,
};

function fakeTask() {
	return {
		finishLine: '1 moved to Garage · 1 not moved',
		finishGroups: [{ key: 'g', title: 'Garage', rows: [row] }],
		visitRows: [
			row,
			{ ...row, key: 'r2', name: 'Saw', status: 'failed', canUndo: false, canRetry: true },
		],
		waitingCount: 0,
		waitingRows: [],
		canUndoLast: true,
		busy: false,
		undo: vi.fn(),
		retry: vi.fn(),
		undoAll: vi.fn(),
		nextBox: vi.fn(),
		backToList: vi.fn(),
	};
}

describe('the finish screen', () => {
	it('shows what moved where and what did not, with Next box and the way out', async () => {
		const task = fakeTask();
		const onleave = vi.fn();
		render(MoveFinish, { task: task as unknown as MoveTask, onleave });
		expect(screen.getByText('1 moved to Garage · 1 not moved')).toBeInTheDocument();
		expect(screen.getByRole('list', { name: 'Garage' })).toHaveTextContent('Drill');
		expect(screen.getByRole('list', { name: 'Not moved' })).toHaveTextContent('Saw');

		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(task.retry).toHaveBeenCalledWith('r2');
		await fireEvent.click(screen.getByRole('button', { name: 'Next box' }));
		expect(task.nextBox).toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Leave Move' }));
		expect(onleave).toHaveBeenCalled();
	});

	it('asks before Undo all', async () => {
		const task = fakeTask();
		render(MoveFinish, { task: task as unknown as MoveTask, onleave: vi.fn() });
		await fireEvent.click(screen.getByRole('button', { name: 'Undo all' }));
		expect(task.undoAll).not.toHaveBeenCalled();
		const confirm = screen.getAllByRole('button', { name: 'Undo all' }).at(-1)!;
		await fireEvent.click(confirm);
		expect(task.undoAll).toHaveBeenCalled();
	});
});
