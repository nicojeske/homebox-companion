import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AfterNavigate } from '@sveltejs/kit';

const mocks = vi.hoisted(() => ({
	navigated: (() => {}) as (navigation: unknown) => void,
	state: {} as { itemOrigin?: string },
	replaceState: vi.fn(),
	loadTree: vi.fn(),
}));

vi.mock('$app/navigation', () => ({
	afterNavigate: (callback: (navigation: unknown) => void) => (mocks.navigated = callback),
	goto: vi.fn(),
	replaceState: mocks.replaceState,
}));
vi.mock('$app/state', () => ({
	page: {
		params: { id: 'i1' },
		get state() {
			return mocks.state;
		},
	},
}));
vi.mock('$lib/components/item-page/ItemView.svelte', () => ({ default: () => {} }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ routeGuards: { itemDetail: () => false } }));

import Page from './+page.svelte';

const url = (path: string) => new URL(path, 'http://localhost');

/** Arrive at the item page, as SvelteKit reports it. */
function arrive(from: string | null, type: AfterNavigate['type'] = 'link') {
	mocks.navigated({
		type,
		from: from ? { url: url(from) } : null,
		to: { url: url('/items/i1') },
	});
}

beforeEach(() => {
	mocks.state = {};
	mocks.replaceState.mockReset();
	mocks.loadTree.mockReset();
});

describe('item page back link', () => {
	it('falls back to Search when opened directly', async () => {
		render(Page);
		arrive(null, 'enter');
		expect(await screen.findByRole('link', { name: 'Back to Search' })).toBeInTheDocument();
		expect(mocks.replaceState).not.toHaveBeenCalled();
	});

	it('names where it came from, steps back there and keeps it on the history entry', async () => {
		const back = vi.spyOn(history, 'back').mockImplementation(() => {});
		render(Page);
		arrive('/add');
		await fireEvent.click(await screen.findByRole('link', { name: 'Back to Add item' }));
		expect(back).toHaveBeenCalled();
		expect(mocks.replaceState).toHaveBeenCalledWith('', { itemOrigin: '/add' });
		back.mockRestore();
	});

	it('reached again by Back or Forward, keeps the origin it had', async () => {
		mocks.state = { itemOrigin: '/' };
		render(Page);
		arrive('/locations/l9', 'popstate');
		expect(await screen.findByRole('link', { name: 'Back to Home' })).toBeInTheDocument();
		expect(mocks.replaceState).not.toHaveBeenCalled();
	});

	it('reads the location tree to name a location', async () => {
		render(Page);
		arrive('/locations/l1');
		expect(await screen.findByRole('link', { name: 'Back to location' })).toBeInTheDocument();
		expect(mocks.loadTree).toHaveBeenCalled();
	});
});
