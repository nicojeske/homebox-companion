import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	params: { q: '', tags: [] as string[], tagMode: 'all', loc: null as string | null, state: 'any' },
	setFilters: vi.fn(),
}));

vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: {
		get params() {
			return mocks.params;
		},
		hits: [],
		setFilters: mocks.setFilters,
	},
}));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: {
		fetched: true,
		loading: false,
		tags: [
			{ id: 't1', name: 'Tools' },
			{ id: 't2', name: 'Garage' },
		],
		tagsById: new Map([
			['t1', { id: 't1', name: 'Tools' }],
			['t2', { id: 't2', name: 'Garage' }],
		]),
		fetchTags: vi.fn(),
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		flatList: [
			{ location: { id: 'l1', name: 'Basement' }, path: 'Basement', displayName: 'Basement' },
		],
	},
}));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: vi.fn() },
}));
vi.mock('$lib/stores/device.svelte', () => ({ device: { isTouch: false, isWide: true } }));

import FilterChips from './FilterChips.svelte';

describe('FilterChips', () => {
	beforeEach(() => {
		mocks.setFilters.mockReset();
		mocks.params = { q: '', tags: [], tagMode: 'all', loc: null, state: 'any' };
	});

	it('offers the three filters when none is set', () => {
		render(FilterChips);
		expect(screen.getByRole('button', { name: /Tags/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Location/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /State/ })).toBeTruthy();
	});

	it('shows set filters as removable chips', async () => {
		mocks.params = { q: '', tags: ['t1'], tagMode: 'all', loc: 'l1', state: 'lent' };
		render(FilterChips);
		expect(screen.getByText('Tag: Tools')).toBeTruthy();
		expect(screen.getByText('In: Basement')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove the Location filter' }));
		expect(mocks.setFilters).toHaveBeenCalledWith({ loc: null });
		await fireEvent.click(screen.getByRole('button', { name: 'Remove the State filter' }));
		expect(mocks.setFilters).toHaveBeenCalledWith({ state: 'any' });
	});

	it('shows the all / any switch only with 2 or more Tags, all by default', async () => {
		mocks.params = { q: '', tags: ['t1'], tagMode: 'all', loc: null, state: 'any' };
		const one = render(FilterChips);
		expect(screen.queryByRole('radiogroup', { name: 'Items with' })).toBeNull();
		one.unmount();

		mocks.params = { q: '', tags: ['t1', 't2'], tagMode: 'all', loc: null, state: 'any' };
		render(FilterChips);
		expect(screen.getByRole('radio', { name: 'All' }).getAttribute('aria-checked')).toBe('true');
		await fireEvent.click(screen.getByRole('radio', { name: 'Any' }));
		expect(mocks.setFilters).toHaveBeenCalledWith({ tagMode: 'any' });
	});

	it('picks a State from the sheet', async () => {
		render(FilterChips);
		await fireEvent.click(screen.getByRole('button', { name: /State/ }));
		await fireEvent.click(screen.getByRole('radio', { name: /Lent out/ }));
		expect(mocks.setFilters).toHaveBeenCalledWith({ state: 'lent' });
	});
});
