import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { goto, start, goTo, print, getItem } = vi.hoisted(() => ({
	goto: vi.fn(async () => {}),
	start: vi.fn(async () => {}),
	goTo: vi.fn(async () => {}),
	print: vi.fn(async () => {}),
	getItem: vi.fn(),
}));
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$lib/workflows/shelfSession.svelte', () => ({ shelfSession: { start, goTo } }));
vi.mock('$lib/api/items', () => ({
	items: { get: getItem, getThumbnail: vi.fn(async () => ({ url: 'blob:x', revoke() {} })) },
}));
vi.mock('$lib/workflows/bulkPrintTags.svelte', () => ({
	bulkPrintTags: { start: print, printing: false },
	MAX_ITEMS: 100,
}));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({
	printerSettings: { ensureLoaded: vi.fn(async () => {}) },
}));
vi.mock('$lib/workflows/shelfSubmit.svelte', () => {
	const shelfSubmit = {
		done: null as unknown,
		clearDone: () => (shelfSubmit.done = null),
	};
	return { shelfSubmit };
});

import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
import ShelfDoneStep from './ShelfDoneStep.svelte';

let assetIds: Record<string, string>;

beforeEach(() => {
	vi.clearAllMocks();
	assetIds = { a: '000-000', u: '000-005' };
	getItem.mockImplementation(async (id: string) => ({
		name: id === 'a' ? 'Saw' : 'Old drill',
		assetId: assetIds[id],
		thumbnailId: null,
	}));
	(shelfSubmit as { done: unknown }).done = {
		location: { id: 'l', path: 'Garage › Shelf 2' },
		added: [{ id: 'a', name: 'Saw', tagged: false }],
		updated: [{ id: 'u', name: 'Old drill' }],
		tagged: 0,
	};
});

describe('Done', () => {
	it('lists every item as a row to its page, with tag numbers, and offers Print tags', async () => {
		render(ShelfDoneStep);
		expect(await screen.findByText('1 not tagged')).toBeTruthy();
		expect(screen.getByRole('link', { name: /Saw/ }).getAttribute('href')).toBe('/items/a');
		const updated = screen.getByRole('link', { name: /Old drill/ });
		expect(updated.getAttribute('href')).toBe('/items/u');
		expect(updated.textContent).toContain('000-005');
		await fireEvent.click(screen.getByRole('button', { name: 'Print tags' }));
		expect(print).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), 1);
	});

	it('with more than 100 untagged the button says how many it prints', async () => {
		const added = Array.from({ length: 101 }, (_, i) => ({
			id: `a${i}`,
			name: 'Saw',
			tagged: false,
		}));
		getItem.mockResolvedValue({ name: 'Saw', assetId: null, thumbnailId: null });
		(shelfSubmit.done as { added: unknown }).added = added;
		render(ShelfDoneStep);
		expect(await screen.findByText('101 not tagged')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Print the first 100 tags' }));
		expect(print).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), 100);
	});

	it('has no Print tags with everything tagged', async () => {
		assetIds.a = '000-004';
		(shelfSubmit.done as { added: { tagged: boolean }[] }).added[0].tagged = true;
		render(ShelfDoneStep);
		expect(await screen.findByText('000-004')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Print tags' })).toBeNull();
	});

	it('Move all to… opens the location picker', async () => {
		render(ShelfDoneStep);
		await fireEvent.click(await screen.findByRole('button', { name: 'Move all to…' }));
		expect(await screen.findByRole('dialog')).toBeTruthy();
	});

	it('offers Move all to… for updated items alone once they are read on the shelf', async () => {
		(shelfSubmit.done as { added: unknown }).added = [];
		getItem.mockResolvedValue({ name: 'Old drill', assetId: null, parent: { id: 'l' } });
		render(ShelfDoneStep);
		expect(await screen.findByRole('button', { name: 'Move all to…' })).toBeTruthy();
	});

	it('reads the items again after a write elsewhere, such as the Undo of a move', async () => {
		render(ShelfDoneStep);
		await screen.findByText('1 not tagged');
		getItem.mockClear();
		itemWriteSignal.bump();
		await vi.waitFor(() => expect(getItem).toHaveBeenCalledTimes(2));
	});

	it('Scan another shelf asks for the location', async () => {
		render(ShelfDoneStep);
		await fireEvent.click(screen.getByRole('button', { name: 'Scan another shelf' }));
		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/shelf/location', { replaceState: true })
		);
		expect(start).not.toHaveBeenCalled();
	});

	it('More in this location goes to Capture with the location kept', async () => {
		render(ShelfDoneStep);
		await fireEvent.click(screen.getByRole('button', { name: 'More in this location' }));
		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/shelf/capture', { replaceState: true })
		);
		expect(start).toHaveBeenCalledWith('l', 'capture');
	});
});
