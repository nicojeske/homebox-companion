import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	device: { isWide: false, isMouse: false, isTouch: true },
	state: {
		hits: [] as unknown[],
		total: 0,
		hasMore: false,
		loading: false,
		loadingMore: false,
		refreshing: false,
		settled: true,
		error: null as string | null,
		status: null,
		params: { q: 'cable', tags: [], tagMode: 'all', loc: null, state: 'any' } as Record<
			string,
			unknown
		>,
		loadMore: async () => {},
		refresh: async () => {},
		submit: () => {},
	},
	query: vi.fn(),
}));
vi.mock('$lib/stores/device.svelte', () => ({ device: h.device }));
vi.mock('$lib/search/searchState.svelte', () => ({ searchState: h.state }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { counts: null } }));
vi.mock('$lib/api/search', () => ({ search: { query: h.query } }));
vi.mock('$lib/api/items', () => ({ items: { getThumbnail: vi.fn(() => new Promise(() => {})) } }));

import { Selection } from '$lib/selection/selection.svelte';
import type { SearchHit } from '$lib/types';
import SearchResults from './SearchResults.svelte';

const hit = (id: string, gone = false): SearchHit => ({
	id,
	name: `Item ${id}`,
	assetId: null,
	quantity: 1,
	thumbnailId: null,
	path: [{ id: 'k', name: 'Kitchen' }],
	tags: [],
	state: gone ? { status: 'gone', loan: null } : { status: 'home', loan: null },
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	matchField: null,
	matchLabel: null,
	snippet: [],
});

function setup(
	hits: SearchHit[],
	opts: { wide?: boolean; hasMore?: boolean; total?: number } = {}
) {
	h.device.isWide = opts.wide ?? false;
	h.device.isMouse = opts.wide ?? false;
	h.state.hits = hits;
	h.state.total = opts.total ?? hits.length;
	h.state.hasMore = opts.hasMore ?? false;
	const selection = new Selection<SearchHit>();
	const onopen = vi.fn();
	render(SearchResults, { selection, onopen: opts.wide ? onopen : undefined });
	return { selection, onopen };
}

beforeEach(() => {
	h.query.mockReset();
	h.state.params = { q: 'cable', tags: [], tagMode: 'all', loc: null, state: 'any' };
});

describe('SearchResults selection on the phone', () => {
	it('Select turns select mode on: rows then toggle instead of opening, with round checks', async () => {
		const { selection } = setup([hit('a'), hit('b')]);
		expect(screen.getByRole('link', { name: /Item a/ })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Select' }));
		expect(selection.active).toBe(true);
		expect(screen.queryByRole('link', { name: /Item a/ })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: /Item a/ }));
		await fireEvent.click(screen.getByRole('button', { name: /Item b/ }));
		expect(selection.ids).toEqual(['a', 'b']);
		await fireEvent.click(screen.getByRole('button', { name: /Item a/ }));
		expect(selection.ids).toEqual(['b']);
	});

	it('a long press enters select mode with that row ticked', async () => {
		vi.useFakeTimers();
		try {
			const { selection } = setup([hit('a'), hit('b')]);
			const row = screen.getByRole('link', { name: /Item a/ });
			await fireEvent.mouseDown(row);
			vi.advanceTimersByTime(600);
			await fireEvent.mouseUp(row);
			expect(selection.active).toBe(true);
			expect(selection.ids).toEqual(['a']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('Select all takes every result of the query from the index, skipping gone ones, then reads Clear all', async () => {
		h.query.mockResolvedValue({
			hits: [hit('a'), hit('b'), hit('c', true), hit('d')],
			total: 4,
		});
		const { selection } = setup([hit('a'), hit('b')], { hasMore: true, total: 4 });
		await fireEvent.click(screen.getByRole('button', { name: 'Select' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
		await waitFor(() => expect(selection.ids).toEqual(['a', 'b', 'd']));
		expect(h.query).toHaveBeenCalledWith(expect.objectContaining({ q: 'cable', limit: 200 }));
		const clear = await screen.findByRole('button', { name: 'Clear all' });
		// A gone item can still be ticked by hand and Clear all leaves other ticks alone.
		selection.toggle(hit('x'));
		await fireEvent.click(clear);
		expect(selection.ids).toEqual(['x']);
	});

	it('with the State filter on Gone, Select all keeps the gone ones', async () => {
		h.state.params = { ...h.state.params, state: 'gone' };
		h.query.mockResolvedValue({ hits: [hit('c', true)], total: 1 });
		const { selection } = setup([hit('c', true)], { hasMore: true, total: 1 });
		await fireEvent.click(screen.getByRole('button', { name: 'Select' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
		await waitFor(() => expect(selection.ids).toEqual(['c']));
	});
});

describe('SearchResults selection on the desk', () => {
	it('a checkbox ticks without opening the row; clicking the row opens it', async () => {
		const { selection, onopen } = setup([hit('a'), hit('b')], { wide: true });
		await fireEvent.click(screen.getByRole('checkbox', { name: 'Select Item a' }));
		expect(selection.ids).toEqual(['a']);
		expect(onopen).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: /Item b/ }));
		expect(onopen).toHaveBeenCalledWith('b');
		expect(selection.ids).toEqual(['a']);
	});

	it('shift-click ticks the range', async () => {
		const { selection } = setup([hit('a'), hit('b'), hit('c'), hit('d')], { wide: true });
		await fireEvent.click(screen.getByRole('checkbox', { name: 'Select Item a' }));
		await fireEvent.click(screen.getByRole('checkbox', { name: 'Select Item c' }), {
			shiftKey: true,
		});
		expect(selection.ids).toEqual(['a', 'b', 'c']);
	});

	it('the header cell is Select all, and Clear all once everything is ticked', async () => {
		h.query.mockResolvedValue({ hits: [hit('a'), hit('b')], total: 2 });
		const { selection } = setup([hit('a'), hit('b')], { wide: true });
		await fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
		await waitFor(() => expect(selection.ids).toEqual(['a', 'b']));
		await fireEvent.click(await screen.findByRole('checkbox', { name: 'Clear all' }));
		await waitFor(() => expect(selection.count).toBe(0));
	});
});
