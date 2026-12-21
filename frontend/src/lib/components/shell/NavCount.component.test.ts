import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({ lent: 0, overdue: 0, gone: 0 }));
const cleanup = vi.hoisted(() => ({ total: 0 as number | null }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: shown }));
vi.mock('$lib/cleanup/counts.svelte', () => ({ cleanupCounts: cleanup }));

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

	it('shows the Cleanup total, capped at 99+, and nothing at zero or before the first answer', () => {
		cleanup.total = 7;
		const { unmount } = render(NavCount, { id: 'cleanup' });
		expect(screen.getByText('7')).toBeInTheDocument();
		unmount();
		cleanup.total = 240;
		const second = render(NavCount, { id: 'cleanup' });
		expect(screen.getByText('99+')).toBeInTheDocument();
		second.unmount();
		for (const total of [0, null]) {
			cleanup.total = total;
			const view = render(NavCount, { id: 'cleanup' });
			expect(view.container.textContent).toBe('');
			view.unmount();
		}
	});
});
