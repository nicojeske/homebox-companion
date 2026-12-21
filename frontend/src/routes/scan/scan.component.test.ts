import { render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	url: new URL('http://app.test/scan?code=a1281'),
	authed: true,
	submit: vi.fn<(raw: string) => Promise<void>>(),
	goto: vi.fn(async (url: string) => {
		mocks.url = new URL(url, mocks.url);
	}),
}));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return mocks.url;
		},
	},
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({
	applyRouteGuard: () => {
		if (!mocks.authed)
			mocks.goto(`/login?returnTo=${encodeURIComponent(mocks.url.pathname + mocks.url.search)}`);
		return mocks.authed;
	},
}));
vi.mock('$lib/scan/scanRouter.svelte', () => ({ scanRouter: { submit: mocks.submit } }));

import ScanRedirect from './+page.svelte';

describe('/scan?code=', () => {
	beforeEach(() => {
		mocks.url = new URL('http://app.test/scan?code=a1281');
		mocks.authed = true;
		mocks.submit.mockReset();
		mocks.goto.mockClear();
	});

	it('hands the code to the scan router, which opens what it is', async () => {
		// The router navigates to the item while the code is handled
		mocks.submit.mockImplementation(async () => {
			mocks.url = new URL('http://app.test/items/abc');
		});
		render(ScanRedirect);
		await waitFor(() => expect(mocks.submit).toHaveBeenCalledWith('a1281'));
		expect(mocks.goto).not.toHaveBeenCalledWith('/', expect.anything());
	});

	it('replaces the address with bare /scan first, so Back does not scan the code again', async () => {
		mocks.submit.mockImplementation(async () => {
			expect(mocks.goto).toHaveBeenCalledWith('/scan', { replaceState: true });
		});
		render(ScanRedirect);
		await waitFor(() => expect(mocks.submit).toHaveBeenCalled());
	});

	it('goes Home when the code opened nothing (a lookup error)', async () => {
		mocks.submit.mockResolvedValue(undefined);
		render(ScanRedirect);
		await waitFor(() => expect(mocks.goto).toHaveBeenCalledWith('/', { replaceState: true }));
	});

	it('signed out: goes to login with the code kept for afterwards, and scans nothing', async () => {
		mocks.authed = false;
		render(ScanRedirect);
		await waitFor(() =>
			expect(mocks.goto).toHaveBeenCalledWith('/login?returnTo=%2Fscan%3Fcode%3Da1281')
		);
		expect(mocks.submit).not.toHaveBeenCalled();
	});
});

describe('/scan without a code', () => {
	it('is not a page: it goes Home', async () => {
		mocks.url = new URL('http://app.test/scan');
		mocks.goto.mockClear();
		render(ScanRedirect);
		await waitFor(() => expect(mocks.goto).toHaveBeenCalledWith('/', { replaceState: true }));
		expect(mocks.submit).not.toHaveBeenCalled();
	});
});
