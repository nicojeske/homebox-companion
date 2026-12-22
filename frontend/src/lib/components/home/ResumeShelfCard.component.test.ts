import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ResumeShelfCard from './ResumeShelfCard.svelte';

const card = {
	path: 'Garage › Shelf 2',
	count: '4 cards',
	age: '5 minutes ago',
	photo: null,
	href: '/shelf/review',
};

describe('ResumeShelfCard', () => {
	it('shows the path, count and age, and links to the step', () => {
		render(ResumeShelfCard, { card, href: '/shelf/review', ondiscard: vi.fn() });
		expect(screen.getByText('Garage › Shelf 2')).toBeTruthy();
		expect(screen.getByText('4 cards · 5 minutes ago')).toBeTruthy();
		expect(screen.getByRole('link').getAttribute('href')).toBe('/shelf/review');
	});

	it('Discard in the menu asks before it discards', async () => {
		const ondiscard = vi.fn();
		render(ResumeShelfCard, { card, href: '/shelf/review', ondiscard });
		await fireEvent.click(screen.getByRole('button', { name: 'Shelf scan options' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
		expect(ondiscard).not.toHaveBeenCalled();
		const buttons = screen.getAllByRole('button', { name: 'Discard' });
		await fireEvent.click(buttons[buttons.length - 1]);
		expect(ondiscard).toHaveBeenCalledOnce();
	});
});
