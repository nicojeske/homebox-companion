import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	loadTree: vi.fn(),
	revalidate: vi.fn(),
	refreshCleanup: vi.fn(),
}));
vi.mock('$lib/cleanup/counts.svelte', () => ({
	cleanupCounts: { refresh: mocks.refreshCleanup },
}));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: { revalidate: mocks.revalidate },
}));

import { refreshAfterLocationWrite } from './locationWrite';

beforeEach(() => {
	mocks.loadTree.mockReset().mockResolvedValue(undefined);
	mocks.revalidate.mockReset();
	mocks.refreshCleanup.mockReset();
});

describe('refreshAfterLocationWrite', () => {
	it('re-reads the location tree (the pickers) and an open Search (its paths)', async () => {
		await refreshAfterLocationWrite();
		expect(mocks.loadTree).toHaveBeenCalledOnce();
		expect(mocks.revalidate).toHaveBeenCalledOnce();
		expect(mocks.refreshCleanup).toHaveBeenCalledOnce();
	});

	it('still refreshes Search when the tree could not be read', async () => {
		mocks.loadTree.mockRejectedValue(new Error('down'));
		await refreshAfterLocationWrite();
		expect(mocks.revalidate).toHaveBeenCalledOnce();
	});
});
