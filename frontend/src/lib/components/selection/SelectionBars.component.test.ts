import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DeskSelectionBar from './DeskSelectionBar.svelte';
import PhoneSelectionBar from './PhoneSelectionBar.svelte';

describe('PhoneSelectionBar', () => {
	it('reads the count and offers Move, Lend, Gone, Print and More', () => {
		render(PhoneSelectionBar, { count: 5, onleave: () => {} });
		expect(screen.getByText('5 selected')).toBeInTheDocument();
		for (const name of ['Move', 'Lend', 'Gone', 'Print', 'More']) {
			expect(screen.getByRole('button', { name })).toBeInTheDocument();
		}
	});

	it('reports a pressed action, and × leaves select mode', async () => {
		const onaction = vi.fn();
		const onleave = vi.fn();
		render(PhoneSelectionBar, { count: 2, onaction, onleave });
		await fireEvent.click(screen.getByRole('button', { name: 'Lend' }));
		expect(onaction).toHaveBeenCalledWith('lend');
		await fireEvent.click(screen.getByRole('button', { name: 'Leave select mode' }));
		expect(onleave).toHaveBeenCalledOnce();
	});

	it('keeps the rest behind More, Delete last, and reports them too', async () => {
		const onaction = vi.fn();
		render(PhoneSelectionBar, { count: 2, onaction, onleave: () => {} });
		expect(screen.queryByRole('button', { name: 'Add tag' })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'More' }));
		const names = screen
			.getAllByRole('button')
			.map((b) => b.textContent?.trim())
			.filter((t) =>
				['Returned', 'Not gone after all', 'Add tag', 'Remove tag', 'Delete'].includes(t ?? '')
			);
		expect(names).toEqual(['Returned', 'Not gone after all', 'Add tag', 'Remove tag', 'Delete']);
		await fireEvent.click(screen.getByRole('button', { name: 'Remove tag' }));
		expect(onaction).toHaveBeenCalledWith('removeTag');
		expect(screen.queryByRole('button', { name: 'Add tag' })).toBeNull();
	});
});

describe('With nothing ticked (M19)', () => {
	it('the phone bar offers only ×', () => {
		render(PhoneSelectionBar, { count: 0, onleave: () => {} });
		for (const name of ['Move', 'Lend', 'Gone', 'Print', 'More']) {
			expect(screen.getByRole('button', { name })).toBeDisabled();
		}
		expect(screen.getByRole('button', { name: 'Leave select mode' })).toBeEnabled();
	});

	it('the desk bar offers only Clear', () => {
		render(DeskSelectionBar, { count: 0, onclear: () => {} });
		for (const name of ['Move', 'Lend', 'Gone', 'Delete']) {
			expect(screen.getByRole('button', { name })).toBeDisabled();
		}
	});
});

describe('DeskSelectionBar', () => {
	it('keeps a long dismiss label short on the bar and whole in its name (the bar stays two rows)', () => {
		render(DeskSelectionBar, {
			count: 2,
			onclear: () => {},
			dismissLabel: 'Dismiss · No photo on purpose',
		});
		const button = screen.getByRole('button', { name: 'Dismiss · No photo on purpose' });
		expect(button).toHaveTextContent(/^Dismiss$/);
	});

	it('shows the count and every action in order, Delete after them', () => {
		render(DeskSelectionBar, { count: 12, onclear: () => {} });
		expect(screen.getByText('12 selected')).toBeInTheDocument();
		const names = screen.getAllByRole('button').map((b) => b.textContent?.trim());
		expect(names).toEqual([
			'Move',
			'Lend',
			'Gone',
			'Returned',
			'Not gone after all',
			'Add tag',
			'Remove tag',
			'Print tags',
			'Delete',
			'',
		]);
	});

	it('reports actions, and × clears', async () => {
		const onaction = vi.fn();
		const onclear = vi.fn();
		render(DeskSelectionBar, { count: 1, onaction, onclear });
		await fireEvent.click(screen.getByRole('button', { name: 'Print tags' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		expect(onaction.mock.calls).toEqual([['print'], ['delete']]);
		await fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
		expect(onclear).toHaveBeenCalledOnce();
	});
});
