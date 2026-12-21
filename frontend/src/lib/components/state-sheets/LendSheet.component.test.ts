import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ suggest: vi.fn(), remove: vi.fn() }));
vi.mock('$lib/api/borrowers', () => ({
	borrowers: { suggest: mocks.suggest, remove: mocks.remove },
}));

import LendSheet from './LendSheet.svelte';

const onlend = vi.fn();

function mount(props: Record<string, unknown> = {}) {
	return render(LendSheet, { open: true, itemName: 'Drill', onlend, ...props });
}

describe('LendSheet', () => {
	beforeEach(() => {
		mocks.suggest.mockReset().mockResolvedValue(['Jonas', 'Joanna']);
		mocks.remove.mockReset().mockResolvedValue(undefined);
		onlend.mockReset().mockResolvedValue(true);
	});

	it('needs a borrower before Lend works, then sends the trimmed name', async () => {
		mount();
		const lend = screen.getByRole('button', { name: 'Lend' });
		expect((lend as HTMLButtonElement).disabled).toBe(true);

		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: ' Ben ' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Lend' }));

		await waitFor(() => expect(onlend).toHaveBeenCalledTimes(1));
		expect(onlend.mock.calls[0][0]).toMatchObject({ borrower: 'Ben', dueBack: null });
	});

	it('fills the name from a suggestion and removes one with x', async () => {
		mount();
		await screen.findByText('Jonas');

		await fireEvent.click(screen.getByRole('button', { name: 'Remove Joanna from the list' }));
		expect(screen.queryByText('Joanna')).toBeNull();
		expect(mocks.remove).toHaveBeenCalledWith('Joanna');

		await fireEvent.click(screen.getByText('Jonas'));
		expect((screen.getByLabelText('Lent to') as HTMLInputElement).value).toBe('Jonas');
	});

	it('is prefilled as Edit loan and resets Lent since for another borrower', async () => {
		mount({ loan: { lentTo: 'Jonas', lentSince: '2026-11-12', dueBack: '2026-12-01' } });
		expect(screen.getByRole('dialog').textContent).toContain('Edit loan');
		expect((screen.getByLabelText('Lent to') as HTMLInputElement).value).toBe('Jonas');
		expect((screen.getByLabelText('Lent since') as HTMLInputElement).value).toBe('2026-11-12');
		expect((screen.getByLabelText('Due back') as HTMLInputElement).value).toBe('2026-12-01');

		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: 'Ben' } });

		expect((screen.getByLabelText('Lent since') as HTMLInputElement).value).not.toBe('2026-11-12');
	});

	it('stays open with a message when the loan was not made', async () => {
		onlend.mockResolvedValue(false);
		mount();
		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: 'Ben' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Lend' }));

		expect(await screen.findByRole('alert')).toBeTruthy();
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it("shows the reason it was not made, in the caller's words", async () => {
		onlend.mockResolvedValue('Who is it lent to?');
		mount();
		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: 'Ben' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Lend' }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Who is it lent to?');
	});

	it('says that lending a gone item brings it back', () => {
		mount({ gone: true });

		expect(screen.getByText('This brings it back from gone.')).toBeTruthy();
	});
});
