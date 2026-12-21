import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ShelfResumeChoice from './ShelfResumeChoice.svelte';

describe('ShelfResumeChoice', () => {
	it('Continue names the session location and calls back', async () => {
		const oncontinue = vi.fn();
		render(ShelfResumeChoice, { path: 'Garage › Shelf 2', oncontinue, onstartnew: vi.fn() });
		await fireEvent.click(
			screen.getByRole('button', { name: 'Continue scanning Garage › Shelf 2' })
		);
		expect(oncontinue).toHaveBeenCalled();
	});

	it('Start new asks before it discards', async () => {
		const onstartnew = vi.fn();
		render(ShelfResumeChoice, { path: 'Garage', oncontinue: vi.fn(), onstartnew });
		await fireEvent.click(screen.getByRole('button', { name: 'Start new' }));
		expect(onstartnew).not.toHaveBeenCalled();
		const buttons = screen.getAllByRole('button', { name: 'Start new' });
		await fireEvent.click(buttons[buttons.length - 1]);
		expect(onstartnew).toHaveBeenCalledOnce();
	});
});
