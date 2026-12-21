import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	getThumbnail: vi.fn(),
	problems: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: mocks }));
vi.mock('$lib/api', () => ({
	items: mocks,
	customFields: { list: vi.fn().mockResolvedValue([]) },
}));
vi.mock('$lib/api/settings', async (importOriginal) => ({
	...(await importOriginal<object>()),
	customFields: { list: vi.fn().mockResolvedValue([]) },
	getConfig: vi.fn().mockResolvedValue({ homebox_url: 'http://hb' }),
}));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: { fetchTags: vi.fn().mockResolvedValue(undefined), tags: [] },
}));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/components/cleanup/NeedsALook.svelte', async () => ({
	default: (await import('../cleanup/tests/ItemViewStub.svelte')).default,
}));

import ItemViewSwap from './ItemViewSwap.svelte';

const item = (id: string) => ({
	id,
	name: `Item ${id}`,
	description: null,
	quantity: 1,
	assetId: null,
	insured: false,
	archived: false,
	manufacturer: null,
	modelNumber: null,
	serialNumber: null,
	purchasePrice: 0,
	purchaseFrom: null,
	notes: null,
	parent: null,
	tags: [],
	fields: [],
	attachments: [],
	state: { status: 'home', loan: null },
	thumbnailId: null,
	path: [],
	createdAt: null,
	updatedAt: null,
});

describe('ItemView', () => {
	it('swaps to the next item (One at a time Skip) without an error', async () => {
		mocks.get.mockImplementation(async (id: string) => item(id));
		mocks.getThumbnail.mockRejectedValue(new Error('none'));
		const errors: unknown[] = [];
		const onError = (e: ErrorEvent) => errors.push(e.error);
		window.addEventListener('error', onError);
		render(ItemViewSwap, { ids: ['a', 'b'] });
		await screen.findAllByText('Item a');
		await fireEvent.click(screen.getByText('Next'));
		await waitFor(() => expect(screen.getAllByText('Item b').length).toBeGreaterThan(0));
		window.removeEventListener('error', onError);
		expect(errors).toEqual([]);
	});
});
