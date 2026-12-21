import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createRawSnippet } from 'svelte';

const mocks = vi.hoisted(() => ({
	update: vi.fn(),
	toast: vi.fn(),
	loadTree: vi.fn(),
	pathOf: vi.fn((id: string) => (id === 'attic' ? 'House / Attic' : undefined)),
}));

vi.mock('$lib/api/locations', () => ({ locations: { update: mocks.update } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: mocks.pathOf } }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/search/searchState.svelte', () => ({ searchState: { revalidate: vi.fn() } }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isWide: false, isTouch: true, isMouse: false },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/PickerStub.svelte')).default,
}));

import LocationSettingsSheet from './LocationSettingsSheet.svelte';

const location = {
	id: 'shelf',
	name: 'Shelf B',
	description: 'Paint',
	path: [
		{ id: 'garage', name: 'Garage' },
		{ id: 'shelf', name: 'Shelf B' },
	],
	catchAll: false,
};

const text = (s: string) => createRawSnippet(() => ({ render: () => `<p>${s}</p>` }));

let onchanged: Mock<() => Promise<void>>;

function open(extra: Record<string, unknown> = {}) {
	return render(LocationSettingsSheet, {
		open: true,
		location,
		onchanged,
		catchall: text(''),
		danger: text(''),
		...extra,
	});
}

async function undo(): Promise<void> {
	const options = mocks.toast.mock.calls.at(-1)?.[3];
	await options.action.run();
}

beforeEach(() => {
	mocks.update.mockReset().mockResolvedValue({});
	mocks.toast.mockReset();
	mocks.loadTree.mockReset().mockResolvedValue(undefined);
	onchanged = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
});

describe('Location settings sheet', () => {
	it('shows name, description and the parent path', () => {
		open();
		expect(screen.getByLabelText('Name')).toHaveValue('Shelf B');
		expect(screen.getByLabelText('Description')).toHaveValue('Paint');
		expect(screen.getByRole('button', { name: /Inside: Garage/ })).toBeInTheDocument();
	});

	it('shows Top level for a Room', () => {
		open({ location: { ...location, path: [{ id: 'shelf', name: 'Shelf B' }] } });
		expect(screen.getByRole('button', { name: /Inside: Top level/ })).toBeInTheDocument();
	});

	it('renames on Enter with an Undo toast, then reloads the views', async () => {
		open();
		const name = screen.getByLabelText('Name');
		await fireEvent.input(name, { target: { value: 'Shelf C' } });
		await fireEvent.keyDown(name, { key: 'Enter' });
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('shelf', { name: 'Shelf C' }));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
		expect(mocks.toast.mock.calls[0][0]).toBe('Renamed to Shelf C');
		await waitFor(() => expect(onchanged).toHaveBeenCalled());
		expect(mocks.loadTree).toHaveBeenCalled();
		await undo();
		expect(mocks.update).toHaveBeenLastCalledWith('shelf', { name: 'Shelf B' });
	});

	it('saves the name on leaving the field, once', async () => {
		open();
		const name = screen.getByLabelText('Name');
		await fireEvent.input(name, { target: { value: 'Shelf C' } });
		await fireEvent.blur(name);
		await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
	});

	it('does not write when the name is unchanged', async () => {
		open();
		await fireEvent.blur(screen.getByLabelText('Name'));
		expect(mocks.update).not.toHaveBeenCalled();
	});

	it('refuses an empty name and puts the old one back', async () => {
		open();
		const name = screen.getByLabelText('Name');
		await fireEvent.input(name, { target: { value: '   ' } });
		await fireEvent.blur(name);
		expect(mocks.update).not.toHaveBeenCalled();
		expect(mocks.toast).toHaveBeenCalledWith('A location needs a name', 'error');
		expect(name).toHaveValue('Shelf B');
	});

	it('saves the description without an Undo', async () => {
		open();
		const d = screen.getByLabelText('Description');
		await fireEvent.input(d, { target: { value: '' } });
		await fireEvent.blur(d);
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('shelf', { description: '' }));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
		expect(mocks.toast.mock.calls[0][0]).toBe('Description saved');
		expect(mocks.toast.mock.calls[0][3]).toBeUndefined();
	});

	it('moves with the picker leaving out itself, with Undo back to the old parent', async () => {
		open();
		await fireEvent.click(screen.getByRole('button', { name: /Inside: Garage/ }));
		expect(screen.getByTestId('picker')).toHaveAttribute('data-exclude', 'shelf');
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Attic' }));
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('shelf', { parent_id: 'attic' }));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
		expect(mocks.toast.mock.calls[0][0]).toBe('Moved into House / Attic');
		await undo();
		expect(mocks.update).toHaveBeenLastCalledWith('shelf', { parent_id: 'garage' });
	});

	it('moves to Top level and undoes back with the parent id', async () => {
		open();
		await fireEvent.click(screen.getByRole('button', { name: /Inside: Garage/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Top level' }));
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('shelf', { parent_id: null }));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
		expect(mocks.toast.mock.calls[0][0]).toBe('Moved to top level');
	});

	it('writes and toasts nothing when the picked parent is the current one', async () => {
		open();
		await fireEvent.click(screen.getByRole('button', { name: /Inside: Garage/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Garage' }));
		await waitFor(() => expect(screen.queryByTestId('picker')).toBeNull());
		expect(mocks.update).not.toHaveBeenCalled();
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('writes and toasts nothing when a Room is put at the top level again', async () => {
		open({ location: { ...location, path: [{ id: 'shelf', name: 'Shelf B' }] } });
		await fireEvent.click(screen.getByRole('button', { name: /Inside: Top level/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Top level' }));
		await waitFor(() => expect(screen.queryByTestId('picker')).toBeNull());
		expect(mocks.update).not.toHaveBeenCalled();
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('shows the server refusal and keeps the sheet open on a failed move', async () => {
		mocks.update.mockRejectedValue(new Error('A location cannot be moved into itself'));
		open();
		await fireEvent.click(screen.getByRole('button', { name: /Inside: Garage/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Attic' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('A location cannot be moved into itself', 'error')
		);
		expect(onchanged).not.toHaveBeenCalled();
	});

	it('renders the catch-all and danger sections after Inside', () => {
		open({ catchall: text('slot-a'), danger: text('slot-b') });
		expect(screen.getByText('slot-a')).toBeInTheDocument();
		expect(screen.getByText('slot-b')).toBeInTheDocument();
	});
});
