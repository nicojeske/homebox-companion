import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({ lent: 0, overdue: 0, gone: 0 }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: shown }));

import NavCount from './NavCount.svelte';

const counts = (lent: number, overdue: number, gone: number) =>
	Object.assign(shown, { lent, overdue, gone });

describe('NavCount', () => {
	it('shows the lent count and, while a loan is overdue, "2 late" in Late Red', () => {
		counts(5, 2, 1);
		render(NavCount, { id: 'lent' });
		expect(screen.getByText('5')).toBeInTheDocument();
		expect(screen.getByText('2 late')).toHaveClass('text-late-red');
	});

	it('shows no late note when nothing is overdue', () => {
		counts(5, 0, 1);
		render(NavCount, { id: 'lent' });
		expect(screen.queryByText(/late/)).toBeNull();
	});

	it('shows the gone count, and nothing for other entries', () => {
		counts(5, 2, 7);
		const { unmount } = render(NavCount, { id: 'gone' });
		expect(screen.getByText('7')).toBeInTheDocument();
		unmount();
		render(NavCount, { id: 'search' });
		expect(screen.queryByText(/\d/)).toBeNull();
	});
});
