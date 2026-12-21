import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BulkDeleteSheet from './BulkDeleteSheet.svelte';

const ondelete = vi.fn();
const onmarkgone = vi.fn();
const names = (n: number) => [
	'Drill',
	'Kettle',
	'Lamp',
	...Array.from({ length: n - 3 }, () => 'x'),
];

describe('BulkDeleteSheet', () => {
	beforeEach(() => {
		ondelete.mockReset();
		onmarkgone.mockReset();
	});

	it('names the first three items and the remainder', () => {
		render(BulkDeleteSheet, { open: true, names: names(12), taggedCount: 0, onmarkgone, ondelete });

		expect(screen.getByRole('dialog').textContent).toContain(
			'Delete Drill, Kettle, Lamp and 9 more?'
		);
	});

	it('names a short selection in full', () => {
		render(BulkDeleteSheet, {
			open: true,
			names: ['Drill', 'Kettle'],
			taggedCount: 0,
			onmarkgone,
			ondelete,
		});

		expect(screen.getByRole('dialog').textContent).toContain('Delete Drill and Kettle?');
	});

	it('says how many asset tags become spare asset tags, only when there are tagged items', () => {
		const { unmount } = render(BulkDeleteSheet, {
			open: true,
			names: names(6),
			taggedCount: 5,
			onmarkgone,
			ondelete,
		});
		expect(screen.getByRole('dialog').textContent).toContain(
			'5 asset tags become spare asset tags.'
		);
		unmount();

		render(BulkDeleteSheet, { open: true, names: names(6), taggedCount: 0, onmarkgone, ondelete });
		expect(screen.getByRole('dialog').textContent).not.toContain('spare asset tag');
	});

	it('leads with Mark gone instead, which closes the sheet and hands over', async () => {
		render(BulkDeleteSheet, { open: true, names: names(4), taggedCount: 0, onmarkgone, ondelete });

		const buttons = screen.getAllByRole('button').map((b) => b.textContent?.trim());
		expect(buttons.indexOf('Mark gone instead')).toBeLessThan(buttons.indexOf('Delete'));
		await fireEvent.click(screen.getByRole('button', { name: 'Mark gone instead' }));

		expect(onmarkgone).toHaveBeenCalledTimes(1);
		expect(ondelete).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('deletes on Delete without a typed confirmation', async () => {
		render(BulkDeleteSheet, { open: true, names: names(4), taggedCount: 0, onmarkgone, ondelete });

		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

		expect(ondelete).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});
});
