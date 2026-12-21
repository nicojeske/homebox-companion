import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import BulkStateSheets from './BulkStateSheets.svelte';

vi.mock('$lib/api/borrowers', () => ({
	borrowers: { suggest: vi.fn().mockResolvedValue([]), remove: vi.fn() },
}));

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('BulkStateSheets', () => {
	it('Gone: Sold has no price and proposes the Gone spec without one', async () => {
		const onpropose = vi.fn();
		render(BulkStateSheets, { gone: true, count: 12, onpropose });
		await fireEvent.click(button('Sold'));
		expect(screen.queryByLabelText('Price')).toBeNull();
		await fireEvent.input(screen.getByLabelText('Buyer'), { target: { value: 'Max' } });
		await fireEvent.click(button('Mark gone'));

		await waitFor(() => expect(onpropose).toHaveBeenCalledTimes(1));
		expect(onpropose.mock.calls[0][0].destination).toMatchObject({
			kind: 'gone',
			reason: 'Sold',
			details: { buyer: 'Max' },
		});
		expect(JSON.stringify(onpropose.mock.calls[0][0])).not.toContain('price');
	});

	it('Lend: proposes a Lend spec with the typed Borrower', async () => {
		const onpropose = vi.fn();
		render(BulkStateSheets, { lend: true, count: 3, onpropose });
		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: ' Jonas ' } });
		await fireEvent.click(button('Lend'));

		await waitFor(() => expect(onpropose).toHaveBeenCalledTimes(1));
		expect(onpropose.mock.calls[0][0].destination).toMatchObject({
			kind: 'lend',
			borrower: 'Jonas',
		});
	});
});
