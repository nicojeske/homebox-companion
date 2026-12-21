import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/api/items', () => ({
	items: { getThumbnail: vi.fn(() => new Promise(() => {})) },
}));

import { SearchState } from '$lib/search/searchState.svelte';
import type { SearchHit, SearchResponse } from '$lib/types';
import MaybeMeant from './MaybeMeant.svelte';

const hit = (id: string, name: string): SearchHit => ({
	id,
	name,
	assetId: null,
	quantity: 1,
	thumbnailId: null,
	path: [{ id: 'kitchen', name: 'Kitchen' }],
	tags: [],
	state: { status: 'home', loan: null },
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	matchField: null,
	matchLabel: null,
	snippet: [],
});

/** A Search that answered `q` with `maybe_meant`. */
async function searched(maybeMeant: SearchHit[] | undefined): Promise<SearchState> {
	const answer: SearchResponse = {
		hits: [],
		total: 0,
		offset: 0,
		limit: 50,
		status: { building: false, refreshing: false, indexed: 3, total: 3, updated_at: null },
		did_you_mean: null,
		maybe_meant: maybeMeant,
	};
	const search = new SearchState({
		query: async () => answer,
		refresh: async () => answer.status,
		status: async () => answer.status,
		navigate: () => {},
	});
	search.open(new URLSearchParams('q=Wasserkocher'));
	await vi.waitFor(() => expect(search.settled).toBe(true));
	return search;
}

describe('Maybe you meant', () => {
	it('lists the items found by meaning under their own header, linking to the item page', async () => {
		const search = await searched([hit('kettle', 'Electric kettle')]);
		render(MaybeMeant, { search });

		expect(screen.getByRole('heading', { name: 'Maybe you meant' })).toBeInTheDocument();
		const list = screen.getByRole('list', { name: 'Maybe you meant' });
		expect(within(list).getByText('Electric kettle')).toBeInTheDocument();
		expect(within(list).getByRole('link')).toHaveAttribute('href', '/items/kettle');
	});

	it('shows nothing when the server sends none (semantic search off, or enough hits)', async () => {
		for (const none of [[], undefined]) {
			const { container } = render(MaybeMeant, { search: await searched(none) });
			expect(container.querySelector('section')).toBeNull();
		}
		expect(screen.queryByText('Maybe you meant')).toBeNull();
	});

	it('opens a row in place when the list and detail panes ask for it', async () => {
		const onopen = vi.fn();
		const search = await searched([hit('kettle', 'Electric kettle')]);
		render(MaybeMeant, { search, onopen });

		await fireEvent.click(screen.getByText('Electric kettle'));

		expect(onopen).toHaveBeenCalledWith('kettle');
	});
});
