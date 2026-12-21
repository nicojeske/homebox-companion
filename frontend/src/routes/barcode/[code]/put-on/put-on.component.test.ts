import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	params: { code: '4006381333931' },
	query: vi.fn(),
	get: vi.fn(),
	lookup: vi.fn(),
	putBarcode: vi.fn(),
	goto: vi.fn(),
}));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/state', () => ({ page: { params: mocks.params } }));
vi.mock('$lib/api/items', () => ({
	items: { get: mocks.get, getThumbnail: vi.fn() },
}));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.query } }));
vi.mock('$lib/api/barcode', () => ({ barcode: { lookup: mocks.lookup } }));
vi.mock('$lib/services/putBarcode', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/services/putBarcode')>()),
	putBarcode: mocks.putBarcode,
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));

import Page from './+page.svelte';

const hit = (id: string, name: string, place = 'Desk') => ({
	id,
	name,
	assetId: null,
	quantity: 1,
	thumbnailId: null,
	path: [{ id: 'l', name: place }],
	tags: [],
	state: { status: 'home' },
	matchField: null,
	matchLabel: null,
	snippet: [],
});
/** What the index answers: `hits` for any query, or `byWord` for a word of the title. */
const answer = (recent: ReturnType<typeof hit>[], found?: ReturnType<typeof hit>) =>
	mocks.query.mockImplementation(async ({ q }: { q?: string }) => ({
		hits: !q ? recent : found && found.name.toLowerCase().includes(q) ? [found] : [],
		total: 0,
	}));

beforeEach(() => {
	Object.values(mocks).forEach((m) => 'mockReset' in m && m.mockReset());
	answer([hit('a', 'Cordless Drill'), hit('b', 'Stabilo Point 88 pens')]);
	mocks.lookup.mockResolvedValue({
		code: '4006381333931',
		status: 'hit',
		product: { title: 'STABILO Point 88 Fineliner', brand: 'STABILO' },
	});
	mocks.get.mockResolvedValue({ fields: [] });
	mocks.putBarcode.mockResolvedValue(undefined);
	mocks.goto.mockResolvedValue(undefined);
});

const rowNames = async () =>
	(await screen.findAllByRole('button', { name: /Drill|Stabilo/ })).map(
		(r) => /Drill|Stabilo/.exec(r.textContent ?? '')?.[0]
	);

describe('/barcode/[code]/put-on', () => {
	it('lists items whose name matches the looked-up title first', async () => {
		render(Page);
		await waitFor(() => expect(mocks.lookup).toHaveBeenCalled());
		await waitFor(async () => expect(await rowNames()).toEqual(['Stabilo', 'Drill']));
		expect(screen.getByText('Put 4006381333931 on...')).toBeInTheDocument();
	});

	it('with an empty query, also lists items found by the title words that are not recent, first', async () => {
		mocks.lookup.mockResolvedValue({
			code: '4006381333931',
			status: 'hit',
			product: { title: 'Stabilo Point 88 Fineliner Marker Pen 0.4mm 5 Pieces', brand: 'STABILO' },
		});
		answer(
			[hit('a', 'Cordless Drill'), hit('b', 'Stabilo Point 88 pens')],
			hit('old', 'Old Fineliner pens', 'Office')
		);
		render(Page);
		const first = await screen.findByRole('button', { name: /Old Fineliner pens/ });
		const rows = screen.getAllByRole('button', { name: /Drill|Stabilo|Fineliner/ });
		expect(rows[0]).toBe(first);
		expect(rows.at(-1)?.textContent).toMatch(/Drill/);
	});

	it('writes the barcode on an item without one and opens its page', async () => {
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Drill/ }));
		await waitFor(() =>
			expect(mocks.putBarcode).toHaveBeenCalledWith('a', '4006381333931', { replace: false })
		);
		await waitFor(() =>
			expect(mocks.goto).toHaveBeenCalledWith(expect.stringContaining('/items/a'))
		);
	});

	it('asks before replacing a different barcode; cancel writes nothing', async () => {
		mocks.get.mockResolvedValue({ fields: [{ name: 'Barcode', textValue: '4260998877664' }] });
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Drill/ }));
		expect(await screen.findByText('Replace barcode 4260998877664?')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(mocks.putBarcode).not.toHaveBeenCalled();
		expect(mocks.goto).not.toHaveBeenCalled();
	});

	it('replaces after the question is confirmed', async () => {
		mocks.get.mockResolvedValue({ fields: [{ name: 'Barcode', textValue: '4260998877664' }] });
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: /Drill/ }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
		await waitFor(() =>
			expect(mocks.putBarcode).toHaveBeenCalledWith('a', '4006381333931', { replace: true })
		);
	});
});
