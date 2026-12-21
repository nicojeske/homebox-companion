import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	params: { assetId: '001-312' },
	recent: vi.fn(),
	search: vi.fn(),
	tagItem: vi.fn(),
	goto: vi.fn(),
}));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/state', () => ({ page: { params: mocks.params } }));
vi.mock('$lib/api/items', () => ({
	items: { recent: mocks.recent, search: mocks.search, getThumbnail: vi.fn() },
}));
vi.mock('$lib/services/tagItem', () => ({ tagItem: mocks.tagItem }));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));

import Page from './+page.svelte';

const recent = (id: string, name: string, assetId: string | null) => ({
	id,
	name,
	assetId,
	thumbnailId: null,
	path: [{ id: 'l', name: 'Garage' }],
});

beforeEach(() => {
	Object.values(mocks).forEach((m) => 'mockReset' in m && m.mockReset());
	mocks.params.assetId = '001-312';
	mocks.recent.mockResolvedValue([
		recent('a', 'Drill', '000-044'),
		recent('b', 'Saw', '1000-005'),
		recent('c', 'Level', '000-100'),
	]);
	mocks.tagItem.mockResolvedValue(undefined);
	mocks.goto.mockResolvedValue(undefined);
});

describe('/tag/[assetId]/put-on', () => {
	it('lists recent items with the not-Tagged one first and marked', async () => {
		render(Page);
		const rows = await screen.findAllByRole('button', { name: /Drill|Saw|Level/ });
		expect(rows.map((r) => /Drill|Saw|Level/.exec(r.textContent ?? '')?.[0])).toEqual([
			'Saw',
			'Drill',
			'Level',
		]);
		expect(screen.getAllByText('not tagged')).toHaveLength(1);
		expect(screen.getByText('Put 001-312 on...')).toBeInTheDocument();
	});

	it('writes the number on a not-Tagged item and opens its page', async () => {
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Saw/ }));
		await waitFor(() => expect(mocks.tagItem).toHaveBeenCalledWith('b', '001-312'));
		await waitFor(() =>
			expect(mocks.goto).toHaveBeenCalledWith(expect.stringContaining('/items/b'))
		);
	});

	it('asks before replacing a tag, and cancel changes nothing', async () => {
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Drill/ }));
		expect(await screen.findByText('Replace 000-044 with 001-312?')).toBeInTheDocument();
		expect(screen.getByText('The old tag becomes spare.')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(mocks.tagItem).not.toHaveBeenCalled();
		expect(mocks.goto).not.toHaveBeenCalled();
	});

	it('replaces after confirming', async () => {
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Drill/ }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
		await waitFor(() => expect(mocks.tagItem).toHaveBeenCalledWith('a', '001-312'));
	});

	it('shows the refusal and stays put when the write fails', async () => {
		mocks.tagItem.mockRejectedValue(new Error('Asset ID 001-312 is already on item Saw'));
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Saw/ }));
		expect(await screen.findByText(/already on item Saw/)).toBeInTheDocument();
		expect(mocks.goto).not.toHaveBeenCalled();
	});
});
