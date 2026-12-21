import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	holdersOf: vi.fn(),
	open: vi.fn(),
}));
vi.mock('$lib/api/entities', () => ({
	entities: { holdersOf: mocks.holdersOf, get: vi.fn() },
}));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: vi.fn() } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({ openDecision: mocks.open }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));

import OpenCodeRow from './OpenCodeRow.svelte';

const drill = {
	id: 'd',
	name: 'Drill',
	isLocation: false,
	archived: false,
	assetId: '001-281',
	thumbnailId: null,
	path: [],
};

describe('OpenCodeRow', () => {
	beforeEach(() => {
		mocks.holdersOf.mockReset().mockResolvedValue({ assetId: '001-281', holders: [drill] });
		mocks.open.mockReset().mockResolvedValue(undefined);
	});

	it('shows nothing for a query that is not a code', async () => {
		render(OpenCodeRow, { query: 'drill', delay: 0 });
		await new Promise((r) => setTimeout(r, 20));
		expect(screen.queryByTestId('open-code-row')).not.toBeInTheDocument();
		expect(mocks.holdersOf).not.toHaveBeenCalled();
	});

	it('shows the row for an exact asset ID, without navigating by itself', async () => {
		render(OpenCodeRow, { query: 'a1281', delay: 0 });
		expect(await screen.findByText('Open 001-281 · Drill')).toBeInTheDocument();
		expect(mocks.open).not.toHaveBeenCalled();
	});

	it('applies the rule when tapped', async () => {
		render(OpenCodeRow, { query: '001-281', delay: 0 });
		await fireEvent.click(await screen.findByTestId('open-code-row'));
		await waitFor(() => expect(mocks.open).toHaveBeenCalledWith({ open: 'item', itemId: 'd' }));
	});
});
