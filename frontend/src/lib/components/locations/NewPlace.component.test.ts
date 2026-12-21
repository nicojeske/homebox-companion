import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	create: vi.fn(),
	loadTree: vi.fn(),
	revalidate: vi.fn(),
	toast: vi.fn(),
}));

vi.mock('$lib/api/locations', () => ({ locations: { create: mocks.create } }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: { revalidate: mocks.revalidate },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));

import NewPlace from './NewPlace.svelte';

const setup = (props = {}) => {
	const oncreated = vi.fn();
	render(NewPlace, { label: '+ New inside Garage', parentId: 'garage', oncreated, ...props });
	return oncreated;
};

beforeEach(() => {
	mocks.create.mockReset().mockResolvedValue({ id: 'new' });
	mocks.loadTree.mockReset().mockResolvedValue(undefined);
	mocks.revalidate.mockReset();
	mocks.toast.mockReset();
});

describe('NewPlace', () => {
	it('opens a name field in place and creates inside the parent', async () => {
		const oncreated = setup();
		await fireEvent.click(screen.getByRole('button', { name: '+ New inside Garage' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: '  Workbench ' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		await waitFor(() => expect(oncreated).toHaveBeenCalledWith('new'));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Workbench', parent_id: 'garage' });
		expect(mocks.loadTree).toHaveBeenCalled();
		expect(mocks.revalidate).toHaveBeenCalled();
		// Back to the button, field gone.
		expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: '+ New inside Garage' })).toBeInTheDocument();
	});

	it('creates at the top level without a parent', async () => {
		setup({ label: '+ New location', parentId: null });
		await fireEvent.click(screen.getByRole('button', { name: '+ New location' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Attic' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		await waitFor(() =>
			expect(mocks.create).toHaveBeenCalledWith({ name: 'Attic', parent_id: null })
		);
	});

	it('refuses an empty name', async () => {
		const oncreated = setup();
		await fireEvent.click(screen.getByRole('button', { name: '+ New inside Garage' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: '   ' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		expect(mocks.create).not.toHaveBeenCalled();
		expect(oncreated).not.toHaveBeenCalled();
		expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
	});

	it('Cancel discards the field and the text', async () => {
		setup();
		await fireEvent.click(screen.getByRole('button', { name: '+ New inside Garage' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Oops' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: '+ New inside Garage' }));
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('');
		expect(mocks.create).not.toHaveBeenCalled();
	});

	it('keeps the form open and says so when creating fails', async () => {
		mocks.create.mockRejectedValue(new Error('boom'));
		const oncreated = setup();
		await fireEvent.click(screen.getByRole('button', { name: '+ New inside Garage' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Shelf' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Could not create the location', 'error')
		);
		expect(oncreated).not.toHaveBeenCalled();
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Shelf');
	});
});
