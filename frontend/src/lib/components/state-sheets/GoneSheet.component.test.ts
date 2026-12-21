import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GoneSheet from './GoneSheet.svelte';

const ongone = vi.fn();

function mount(props: Record<string, unknown> = {}) {
	return render(GoneSheet, { open: true, itemName: 'Kettle', ongone, ...props });
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('GoneSheet', () => {
	beforeEach(() => {
		ongone.mockReset().mockResolvedValue(true);
	});

	it('starts at the Reason, not the date', async () => {
		mount();

		await waitFor(() => expect(document.activeElement).toBe(button('Sold')));
	});

	it('needs a reason before Mark gone works', async () => {
		mount();
		expect(button('Mark gone').disabled).toBe(true);

		await fireEvent.click(button('Lost'));

		expect(button('Lost').getAttribute('aria-pressed')).toBe('true');
		expect(button('Mark gone').disabled).toBe(false);
	});

	it('asks Sold for the buyer only, no price, when the price is left out (bulk Gone)', async () => {
		mount({ withPrice: false });
		await fireEvent.click(button('Sold'));

		expect(screen.getByLabelText('Buyer')).toBeTruthy();
		expect(screen.queryByLabelText('Price')).toBeNull();
	});

	it('asks Sold for buyer and price and sends them with the date', async () => {
		mount();
		await fireEvent.click(button('Sold'));
		await fireEvent.input(screen.getByLabelText('Date'), { target: { value: '2026-12-18' } });
		await fireEvent.input(screen.getByLabelText('Buyer'), { target: { value: 'Max' } });
		await fireEvent.input(screen.getByLabelText('Price'), { target: { value: '40,50' } });
		await fireEvent.click(button('Mark gone'));

		await waitFor(() => expect(ongone).toHaveBeenCalledTimes(1));
		expect(ongone.mock.calls[0][0]).toEqual({
			reason: 'Sold',
			date: '2026-12-18',
			buyer: 'Max',
			price: 40.5,
		});
	});

	it('asks Given away for a recipient, not a buyer', async () => {
		mount();
		await fireEvent.click(button('Given away'));

		expect(screen.queryByLabelText('Buyer')).toBeNull();
		await fireEvent.input(screen.getByLabelText('Given to'), { target: { value: 'Lisa' } });
		await fireEvent.input(screen.getByLabelText('Note'), { target: { value: 'box of cables' } });
		await fireEvent.click(button('Mark gone'));

		await waitFor(() => expect(ongone).toHaveBeenCalledTimes(1));
		expect(ongone.mock.calls[0][0]).toMatchObject({
			reason: 'Given away',
			recipient: 'Lisa',
			note: 'box of cables',
		});
	});

	it('blocks a price that is not one, with a reason', async () => {
		mount();
		await fireEvent.click(button('Sold'));
		await fireEvent.input(screen.getByLabelText('Price'), { target: { value: 'forty' } });

		expect(button('Mark gone').disabled).toBe(true);
		expect(screen.getByText(/The price is a number/)).toBeTruthy();
	});

	it('says the loan ends on a lent item', () => {
		mount({ lentTo: 'Jonas' });

		expect(screen.getByText('This ends the loan to Jonas.')).toBeTruthy();
	});

	it('stays open with a message when it was not marked gone', async () => {
		ongone.mockResolvedValue(false);
		mount();
		await fireEvent.click(button('Thrown away'));
		await fireEvent.click(button('Mark gone'));

		expect(await screen.findByRole('alert')).toBeTruthy();
		expect(screen.getByRole('dialog')).toBeTruthy();
	});
});
