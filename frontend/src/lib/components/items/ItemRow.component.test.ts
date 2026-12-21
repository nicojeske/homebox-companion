import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/items', () => ({
	items: { getThumbnail: vi.fn(() => new Promise(() => {})) },
}));

import type { SearchHit } from '$lib/types';
import ItemRow from './ItemRow.svelte';

const hit = (over: Partial<SearchHit> = {}): SearchHit => ({
	id: 'grinder',
	name: 'Angle Grinder',
	assetId: '000-016',
	quantity: 1,
	thumbnailId: null,
	path: [
		{ id: 'b', name: 'Basement' },
		{ id: 's', name: 'Shelf A' },
		{ id: 'x', name: 'Box 3' },
	],
	tags: [],
	state: { status: 'home', loan: null },
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	matchField: null,
	matchLabel: null,
	snippet: [],
	...over,
});

const loan = { lentTo: 'Jonas', lentSince: null, dueBack: null, dueToday: false, daysOverdue: 0 };

describe('the shared item row', () => {
	it('shows the name, the path, the call number and links to the item page', () => {
		render(ItemRow, { item: hit(), href: '/items/grinder' });
		expect(screen.getByRole('link')).toHaveAttribute('href', '/items/grinder');
		expect(screen.getByText('Angle Grinder')).toBeInTheDocument();
		expect(screen.getByText('Basement › Shelf A › Box 3')).toBeInTheDocument();
		expect(screen.getByText('000-016')).toBeInTheDocument();
	});

	it('with pathLinks, each path segment opens its location page and the rest of the row still opens the item', () => {
		render(ItemRow, { item: hit(), href: '/items/grinder', pathLinks: true });
		const row = screen.getByRole('link', { name: 'Angle Grinder' });
		expect(row).toHaveAttribute('href', '/items/grinder');
		expect(screen.getByRole('link', { name: 'Shelf A' })).toHaveAttribute('href', '/locations/s');
		expect(screen.getByRole('link', { name: 'Basement' })).toHaveAttribute('href', '/locations/b');
		// No link sits inside another.
		expect(document.querySelector('a a')).toBeNull();
	});

	it('with pathLinks on a button row, the row still acts and the segments are links', async () => {
		const onclick = vi.fn();
		render(ItemRow, { item: hit(), onclick, pathLinks: true });
		screen.getByRole('button', { name: 'Angle Grinder' }).click();
		expect(onclick).toHaveBeenCalledTimes(1);
		expect(screen.getByRole('link', { name: 'Box 3' })).toHaveAttribute('href', '/locations/x');
		expect(document.querySelector('button a')).toBeNull();
	});

	it('shows the quantity above one', () => {
		render(ItemRow, { item: hit({ quantity: 200 }) });
		expect(screen.getByText('200 pcs')).toBeInTheDocument();
	});

	it('names the matched field and highlights the match', () => {
		render(ItemRow, {
			item: hit({
				matchField: 'serial',
				matchLabel: 'Serial',
				snippet: [
					{ text: 'XK22', match: true },
					{ text: '-90311', match: false },
				],
			}),
		});
		expect(screen.getByTestId('match-line')).toHaveTextContent('Serial: XK22-90311');
		expect(screen.getByText('XK22').tagName).toBe('MARK');
	});

	it('carries the mini stamp in its status ink', () => {
		const { unmount } = render(ItemRow, {
			item: hit({ state: { status: 'lent', loan: { ...loan, overdue: true, daysOverdue: 18 } } }),
		});
		expect(screen.getByText('Overdue')).toHaveClass('text-late-red');
		unmount();
		render(ItemRow, {
			item: hit({ state: { status: 'lent', loan: { ...loan, overdue: false } } }),
		});
		expect(screen.getByText('Lent')).toHaveClass('text-due-blue');
	});

	it('strikes a gone item through, with the grey Gone stamp', () => {
		render(ItemRow, {
			item: hit({ state: { status: 'gone', loan: null, gone: { reason: 'Sold', date: null } } }),
		});
		expect(screen.getByText('Gone')).toHaveClass('text-withdrawn-grey');
		expect(screen.getByText('Angle Grinder')).toHaveClass('line-through');
	});
});
