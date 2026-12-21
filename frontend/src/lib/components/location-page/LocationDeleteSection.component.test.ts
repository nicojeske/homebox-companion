import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	remove: vi.fn(),
	toast: vi.fn(),
	loadTree: vi.fn(),
	revalidate: vi.fn(),
}));

vi.mock('$lib/api/locations', () => ({ locations: { remove: mocks.remove } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: { revalidate: mocks.revalidate },
}));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isWide: false, isTouch: true, isMouse: false },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/PickerStub.svelte')).default,
}));

import LocationDeleteSection from './LocationDeleteSection.svelte';

const shelf = {
	id: 'shelf',
	name: 'Shelf B',
	description: '',
	path: [
		{ id: 'garage', name: 'Garage' },
		{ id: 'shelf', name: 'Shelf B' },
	],
	catchAll: false,
};
const room = { ...shelf, id: 'garage', name: 'Garage', path: [{ id: 'garage', name: 'Garage' }] };

const onchanged = vi.fn();
const ondeleted = vi.fn();

function show(location = shelf, items = 0, gone = 0, subs = 0) {
	return render(LocationDeleteSection, {
		location,
		counts: { items, lent: 0, gone, toFix: 0 },
		subLocationCount: subs,
		onchanged,
		ondeleted,
	});
}

beforeEach(() => {
	for (const m of [mocks.remove, mocks.toast, onchanged, ondeleted, mocks.revalidate])
		m.mockReset();
	mocks.remove.mockResolvedValue(undefined);
	mocks.loadTree.mockReset().mockResolvedValue(undefined);
});

describe('Delete this location', () => {
	it('is disabled with the counts while it holds items or sub-locations', () => {
		show(shelf, 3, 1, 2);
		const button = screen.getByRole('button', {
			name: 'Delete: only when empty (4 items, 2 sub-locations)',
		});
		expect(button).toBeDisabled();
	});

	it('deletes an empty one after the confirm and reports the parent', async () => {
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		expect(screen.getByText('Delete Shelf B?')).toBeInTheDocument();
		expect(screen.getByText("It's empty.")).toBeInTheDocument();
		expect(mocks.remove).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Delete location' }));
		await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('shelf', undefined));
		await waitFor(() => expect(ondeleted).toHaveBeenCalledWith('garage'));
		expect(mocks.loadTree).toHaveBeenCalled();
		expect(mocks.revalidate).toHaveBeenCalled();
	});

	it('reports no parent for a Room', async () => {
		show(room);
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Delete location' }));
		await waitFor(() => expect(ondeleted).toHaveBeenCalledWith(null));
	});

	it('cancel deletes nothing', async () => {
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(mocks.remove).not.toHaveBeenCalled();
	});

	it('moves only-gone items to the parent, then deletes', async () => {
		show(shelf, 0, 2);
		await fireEvent.click(
			screen.getByRole('button', { name: 'Move 2 gone items to Garage and delete' })
		);
		expect(screen.getByRole('alertdialog')).toHaveTextContent(
			/Its 2 gone items move to Garage and stay gone/
		);
		await fireEvent.click(screen.getByRole('button', { name: 'Move and delete' }));
		await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('shelf', 'garage'));
		await waitFor(() => expect(ondeleted).toHaveBeenCalledWith('garage'));
	});

	it('asks a Room where the gone items go', async () => {
		show(room, 0, 1);
		await fireEvent.click(screen.getByRole('button', { name: 'Move 1 gone item and delete...' }));
		expect(screen.getByTestId('picker')).toHaveAttribute('data-exclude', 'garage');
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Attic' }));
		await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('garage', 'attic'));
		await waitFor(() => expect(ondeleted).toHaveBeenCalledWith(null));
	});

	it('shows the server refusal (409) and refreshes the page', async () => {
		mocks.remove.mockRejectedValue(new Error('Shelf B still holds 1 item'));
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Delete location' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Shelf B still holds 1 item', 'error')
		);
		expect(ondeleted).not.toHaveBeenCalled();
		expect(onchanged).toHaveBeenCalled();
	});
});
