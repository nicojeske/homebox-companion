import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { LogRow } from '$lib/workflows/moveTask.svelte';
import MoveLogRow from './MoveLogRow.svelte';

const base: LogRow = {
	key: 'r1',
	itemId: 'i1',
	name: 'Drill',
	photoId: null,
	destination: 'Garage',
	status: 'done',
	label: 'moved',
	highlight: false,
	reason: '',
	undone: false,
	changedAgain: false,
	canUndo: true,
	canRetry: false,
};

const renderRow = (row: Partial<LogRow>) => {
	const onundo = vi.fn();
	const onretry = vi.fn();
	render(MoveLogRow, { row: { ...base, ...row }, onundo, onretry });
	return { onundo, onretry };
};

describe('MoveLogRow', () => {
	it('puts the brass on a flagged change, whatever its words', () => {
		renderRow({ label: 'taken off the shelf for good', highlight: true });
		expect(screen.getByText('taken off the shelf for good')).toHaveClass('text-brass-ink');
	});

	it('leaves a plain change plain even when its words say "back"', () => {
		renderRow({ label: 'moved to the back', highlight: false });
		expect(screen.getByText('moved to the back')).not.toHaveClass('text-brass-ink');
	});

	it('shows where the item went and what changed, with Undo', async () => {
		const { onundo } = renderRow({ label: 'returned from Jonas and moved' });
		expect(screen.getByText(/→ Garage/)).toBeInTheDocument();
		expect(screen.getByText('returned from Jonas and moved')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
		expect(onundo).toHaveBeenCalled();
	});

	it('gives a no-op row no Undo', () => {
		renderRow({ status: 'noop', label: 'already here', canUndo: false });
		expect(screen.getByText('already here')).toBeInTheDocument();
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});

	it('shows a failed row with its reason and Retry', async () => {
		const { onretry } = renderRow({
			status: 'failed',
			reason: 'Homebox is down',
			canUndo: false,
			canRetry: true,
		});
		expect(screen.getByText('Homebox is down')).toHaveClass('text-late-red');
		await fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
		expect(onretry).toHaveBeenCalled();
	});

	it('strikes an undone row and drops its Undo', () => {
		renderRow({ undone: true, canUndo: false });
		expect(screen.getByText('Drill')).toHaveClass('line-through');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});

	it('greys a row changed again below and drops its Undo', () => {
		renderRow({ changedAgain: true, canUndo: false });
		expect(screen.getByText('changed again below')).toBeInTheDocument();
		expect(screen.getByText('Drill')).toHaveClass('text-ink-faded');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});
});
