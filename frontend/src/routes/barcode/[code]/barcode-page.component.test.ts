import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	params: { code: '4006381333931' },
	items: vi.fn(),
	lookup: vi.fn(),
	query: vi.fn(),
	goto: vi.fn(),
	navigated: (_navigation: unknown): void => {},
}));

vi.mock('$app/navigation', () => ({
	goto: mocks.goto,
	replaceState: vi.fn(),
	afterNavigate: (callback: (navigation: unknown) => void) => (mocks.navigated = callback),
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({ page: { params: mocks.params, state: {} } }));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: mocks.items, lookup: mocks.lookup } }));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.query } }));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));

import Page from './+page.svelte';

beforeEach(() => {
	Object.values(mocks).forEach((m) => 'mockReset' in m && m.mockReset());
	mocks.items.mockResolvedValue({ code: mocks.params.code, items: [] });
	mocks.lookup.mockResolvedValue({
		code: mocks.params.code,
		status: 'miss',
		product: null,
		cached: true,
		looked_up_at: null,
	});
	mocks.query.mockResolvedValue({ hits: [], total: 0 });
});

describe('the way back from /barcode/[code]', () => {
	it('names where the page was opened from', async () => {
		render(Page);
		mocks.navigated({ from: { url: new URL('http://x/move') }, type: 'goto' });
		expect(await screen.findByText('Back to Move things')).toBeInTheDocument();
	});
});

describe('/barcode/[code] with no item on the code', () => {
	it('Add as new item opens Quick-add with the barcode', async () => {
		render(Page);
		await fireEvent.click(await screen.findByRole('button', { name: 'Add as new item' }));
		expect(mocks.goto).toHaveBeenCalledWith('/add?barcode=4006381333931');
	});
});
