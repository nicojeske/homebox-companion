import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { LogRow } from '$lib/workflows/moveTask.svelte';
import MoveLogRow from './MoveLogRow.svelte';

const base: LogRow = {
	key: 'r1',
	itemId: 'i1',
	name: 'Drill',
	photoId: null,
	destination: 'Garage',
	kind: 'location',
	origin: null,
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

/** The line under the name, as read. */
const subLine = () => screen.getByTestId('row-line').textContent?.replace(/\s+/g, ' ').trim();

const renderRow = (row: Partial<LogRow>) => {
	const onundo = vi.fn();
	const onretry = vi.fn();
	const { rerender } = render(MoveLogRow, { row: { ...base, ...row }, onundo, onretry });
	return { onundo, onretry, rerender };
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
		expect(subLine()).toContain('to Garage');
		expect(screen.getByText('returned from Jonas and moved')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
		expect(onundo).toHaveBeenCalled();
	});

	it('opens the item on tap; a code still looked up opens nothing', () => {
		renderRow({});
		expect(screen.getByRole('link', { name: /Drill/ })).toHaveAttribute('href', '/items/i1');
		cleanup();
		renderRow({ itemId: '', name: '000-022', status: 'looking' });
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
	});

	it('gives the name up to two lines', () => {
		renderRow({});
		expect(screen.getByText('Drill')).toHaveClass('line-clamp-2');
	});

	it('shows where a moved item came from; a row stored without it shows only the target', () => {
		renderRow({ origin: 'Shed' });
		expect(subLine()).toBe('Shed → Garage · moved');
		cleanup();
		renderRow({});
		expect(subLine()).toBe('to Garage · moved');
	});

	it('says how many things went along inside, while the move stands', () => {
		renderRow({ origin: 'Shed', inside: 6 });
		expect(subLine()).toBe('Shed → Garage · moved with 6 things inside');
		cleanup();
		renderRow({ inside: 1 });
		expect(subLine()).toBe('to Garage · moved with 1 thing inside');
		cleanup();
		renderRow({ inside: 6, undone: true, canUndo: false });
		expect(subLine()).toBe('to Garage · undone');
	});

	it('flashes and says "scanned twice" when its item is scanned again, and flashes each time', async () => {
		const { rerender } = renderRow({ repeat: { label: 'already here', times: 1 } });
		expect(subLine()).toBe('to Garage · moved · scanned twice');
		expect(screen.getByRole('button', { name: /Undo/ })).toBeInTheDocument();
		const first = screen.getByTestId('row-flash');

		await rerender({ row: { ...base, repeat: { label: 'already here', times: 2 } } });
		expect(screen.getByTestId('row-flash')).not.toBe(first);
	});

	it("says where a grey row's item already is, and has no flash before a repeat", () => {
		const grey = { status: 'noop', label: 'already here', canUndo: false } as const;
		renderRow(grey);
		expect(screen.queryByTestId('row-flash')).not.toBeInTheDocument();
		cleanup();
		renderRow({ ...grey, repeat: { label: 'already here', times: 1 } });
		expect(subLine()).toBe('Already in Garage · scanned twice');
		expect(screen.getByTestId('row-flash')).toBeInTheDocument();
	});

	it('gives a no-op row no Undo', () => {
		renderRow({ status: 'noop', label: 'already here', canUndo: false });
		expect(screen.getByText('Already in Garage')).toBeInTheDocument();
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

	it('retires a failed row the item was filed again after: no red, no Retry', () => {
		renderRow({ status: 'failed', reason: 'down', retired: true, canUndo: false });
		expect(subLine()).toBe('to Garage · not moved, filed again since');
		expect(screen.getByText('not moved, filed again since')).not.toHaveClass('text-late-red');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});

	it('shows the code being looked up', () => {
		renderRow({ status: 'looking', name: '000-022', canUndo: false });
		expect(screen.getByText('Looking up 000-022…')).toBeInTheDocument();
		expect(screen.getByLabelText('Looking up')).toBeInTheDocument();
	});

	it('strikes an undone row and drops its Undo', () => {
		renderRow({ undone: true, canUndo: false });
		expect(screen.getByText('Drill')).toHaveClass('line-through');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});

	it('greys a row changed again above and drops its Undo', () => {
		renderRow({ changedAgain: true, canUndo: false });
		expect(screen.getByText('changed again above')).toBeInTheDocument();
		expect(screen.getByText('Drill')).toHaveClass('text-ink-faded');
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});
});
