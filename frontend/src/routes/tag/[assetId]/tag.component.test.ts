import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';

const mocks = vi.hoisted(() => ({
	params: { assetId: '001-044' },
	holdersOf: vi.fn(),
	printerGet: vi.fn(),
	openDecision: vi.fn(),
	goto: vi.fn(),
}));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));

vi.mock('$app/state', () => ({ page: { params: mocks.params } }));
vi.mock('$lib/api/entities', () => ({ entities: { holdersOf: mocks.holdersOf } }));
vi.mock('$lib/api/items', () => ({ items: { getThumbnail: vi.fn() } }));
vi.mock('$lib/api/printer', () => ({ printer: { get: mocks.printerGet } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({ openDecision: mocks.openDecision }));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));

import Page from './+page.svelte';

function holder(id: string, name: string, path: string[]): EntityHolder {
	return {
		id,
		name,
		isLocation: false,
		archived: false,
		assetId: '001-044',
		thumbnailId: null,
		path: path.map((n, i) => ({ id: `p${i}`, name: n })),
	};
}

beforeEach(() => {
	mocks.params.assetId = '001-044';
	mocks.holdersOf.mockReset();
	mocks.printerGet.mockReset().mockResolvedValue({ next_tag_number: 1500 });
	mocks.openDecision.mockReset();
	mocks.goto.mockReset();
});

describe('/tag/[assetId]', () => {
	it('shows the shared form with every holder linking to its page', async () => {
		mocks.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [holder('i1', 'Drill', ['Garage', 'Shelf']), holder('i2', 'Saw', ['Shed'])],
		});
		render(Page);

		expect(await screen.findByText('2 things carry 001-044')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Choose the one' })).toBeInTheDocument();
		expect(screen.getByText('Garage › Shelf')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Drill/ })).toHaveAttribute(
			'href',
			expect.stringContaining('/items/i1')
		);
		expect(screen.getByRole('link', { name: /Saw/ })).toHaveAttribute(
			'href',
			expect.stringContaining('/items/i2')
		);
		expect(mocks.printerGet).not.toHaveBeenCalled();
	});

	it('shows the spare asset tag page with New item with this tag opening /add with the tag', async () => {
		mocks.params.assetId = 'a312';
		mocks.holdersOf.mockResolvedValue({ assetId: '000-312', holders: [] });
		render(Page);

		expect(await screen.findByText('Spare asset tag · on nothing yet')).toBeInTheDocument();
		expect(screen.getByText('000-312')).toHaveClass('font-record');
		await fireEvent.click(screen.getByRole('button', { name: 'Tag an existing item' }));
		expect(mocks.goto).toHaveBeenCalledWith(expect.stringContaining('/tag/000-312/put-on'));
		await fireEvent.click(screen.getByRole('button', { name: 'New item with this tag' }));
		expect(mocks.goto).toHaveBeenCalledWith(expect.stringContaining('/add?tag=000-312'));
	});

	it('says why a number on nothing is not a spare tag', async () => {
		mocks.params.assetId = '500-000';
		mocks.holdersOf.mockResolvedValue({ assetId: '500-000', holders: [] });
		render(Page);

		expect(
			await screen.findByText('No tag 500-000 has been printed; the next one is 001-500.')
		).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Printer settings' })).toHaveAttribute(
			'href',
			'/settings#settings-printer'
		);
		expect(
			screen.queryByRole('button', { name: 'New item with this tag' })
		).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Search for it' })).toBeInTheDocument();
		expect(screen.queryByText(/Spare asset tag/)).not.toBeInTheDocument();
	});

	it('still explains when the Next tag number cannot be read', async () => {
		mocks.params.assetId = '500-000';
		mocks.holdersOf.mockResolvedValue({ assetId: '500-000', holders: [] });
		mocks.printerGet.mockRejectedValue(new Error('offline'));
		render(Page);

		expect(await screen.findByText(/no telling whether the tag was printed/)).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Printer settings' })).toBeInTheDocument();
	});

	it('opens the holder when exactly one thing carries the number', async () => {
		mocks.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [holder('i1', 'Drill', [])],
		});
		render(Page);

		await waitFor(() =>
			expect(mocks.openDecision).toHaveBeenCalledWith({ open: 'item', itemId: 'i1' })
		);
	});
});
