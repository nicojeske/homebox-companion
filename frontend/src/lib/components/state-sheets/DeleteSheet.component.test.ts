import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DeleteSheet from './DeleteSheet.svelte';

const ondelete = vi.fn();
const onmarkgone = vi.fn();

describe('DeleteSheet', () => {
	beforeEach(() => {
		ondelete.mockReset().mockResolvedValue(true);
		onmarkgone.mockReset();
	});

	it('leads with Mark gone instead, Delete after it', () => {
		render(DeleteSheet, { open: true, itemName: 'Kettle', onmarkgone, ondelete });

		const dialog = screen.getByRole('dialog');
		expect(dialog.textContent).toContain(
			'Delete is for mistakes and duplicates. Did it leave the household?'
		);
		const buttons = screen.getAllByRole('button').map((b) => b.textContent?.trim());
		expect(buttons.indexOf('Mark gone instead')).toBeLessThan(buttons.indexOf('Delete'));
	});

	it('hands Mark gone instead to the caller and closes', async () => {
		render(DeleteSheet, { open: true, itemName: 'Kettle', onmarkgone, ondelete });

		await fireEvent.click(screen.getByRole('button', { name: 'Mark gone instead' }));

		expect(onmarkgone).toHaveBeenCalledTimes(1);
		expect(ondelete).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('deletes on Delete', async () => {
		render(DeleteSheet, { open: true, itemName: 'Kettle', onmarkgone, ondelete });

		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

		expect(ondelete).toHaveBeenCalledTimes(1);
	});

	it('offers only Delete for an item that is gone already', () => {
		render(DeleteSheet, { open: true, itemName: 'Kettle', ondelete });

		expect(screen.queryByRole('button', { name: 'Mark gone instead' })).toBeNull();
		expect(screen.getByRole('dialog').textContent).not.toContain('Did it leave');
	});
});
