import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProblemGroup } from '$lib/api/cleanup';

const mocks = vi.hoisted(() => ({
	update: vi.fn(),
	remove: vi.fn(),
	toast: vi.fn(),
	undoable: vi.fn(),
	refresh: vi.fn(),
}));

vi.mock('$lib/api/locations', () => ({
	locations: { update: mocks.update, remove: mocks.remove },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/services/undoableToast', () => ({ undoableToast: mocks.undoable }));
vi.mock('$lib/services/locationWrite', () => ({ refreshAfterLocationWrite: mocks.refresh }));

import LocationGroupFix from './LocationGroupFix.svelte';

const place = (id: string, name: string, itemCount = 0, goneCount = 0) => ({
	id,
	name,
	path: ['Kitchen', name],
	itemCount,
	goneCount,
	subCount: 0,
});
const set: ProblemGroup = {
	kind: 'location',
	id: 'a',
	members: [],
	reasons: ['name'],
	places: [place('a', 'Pantry', 3), place('b', 'Pantri', 0, 2)],
};
const empty: ProblemGroup = {
	kind: 'location',
	id: 'e',
	members: [],
	reasons: ['empty'],
	places: [place('e', 'Attic')],
};

function open(group: ProblemGroup) {
	const props = {
		group,
		dismissLabel: 'Leave it',
		ondismiss: vi.fn(),
		onchanged: vi.fn(),
		onmerge: vi.fn(),
	};
	render(LocationGroupFix, props);
	return props;
}

describe('LocationGroupFix', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.update.mockResolvedValue({});
		mocks.remove.mockResolvedValue(undefined);
	});

	it('shows each place with its path and counts, and Delete only on an empty one', () => {
		open(set);
		expect(screen.getByText('3 items')).toBeTruthy();
		expect(screen.getByText('0 items, 2 gone')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
		expect(screen.getAllByRole('link')[0].getAttribute('href')).toContain('/locations/a');
	});

	it('does not call a location Empty, or offer Delete, while it holds a sub-location', () => {
		const holder = { ...place('h', 'Shelf B'), subCount: 1 };
		open({ ...set, places: [holder, place('k', 'Shelf Bb', 2)] });
		expect(screen.getByText('1 sub-location')).toBeTruthy();
		expect(screen.queryByText('Empty')).toBeNull();
		expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
	});

	it('renames inline through the location service, then refreshes and offers Undo', async () => {
		const { onchanged } = open(set);
		const box = screen.getAllByLabelText('Name')[1] as HTMLInputElement;
		await fireEvent.input(box, { target: { value: 'Larder' } });
		await fireEvent.keyDown(box, { key: 'Enter' });
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('b', { name: 'Larder' }));
		await waitFor(() => expect(onchanged).toHaveBeenCalled());
		expect(mocks.refresh).toHaveBeenCalled();
		expect(mocks.undoable).toHaveBeenCalledOnce();
		await mocks.undoable.mock.calls[0][1].run();
		expect(mocks.update).toHaveBeenLastCalledWith('b', { name: 'Pantri' });
	});

	it('writes nothing when the name did not change', async () => {
		open(set);
		await fireEvent.blur(screen.getAllByLabelText('Name')[0]);
		expect(mocks.update).not.toHaveBeenCalled();
	});

	it('deletes an empty location after a confirm', async () => {
		const { onchanged } = open(empty);
		await fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete location' }));
		await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('e'));
		await waitFor(() => expect(onchanged).toHaveBeenCalled());
	});

	it('shows the refusal when the service will not delete', async () => {
		mocks.remove.mockRejectedValue(new Error('Location has sub-locations'));
		const { onchanged } = open(empty);
		await fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Delete location' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Location has sub-locations', 'error')
		);
		expect(onchanged).toHaveBeenCalled();
	});

	it('Leave it dismisses the whole group', async () => {
		const { ondismiss } = open(set);
		await fireEvent.click(screen.getByRole('button', { name: 'Leave it' }));
		expect(ondismiss).toHaveBeenCalledWith(set);
	});
});

describe('LocationGroupFix merge buttons', () => {
	it('Merge these 2 opens the flow with every place ticked', async () => {
		const onmerge = vi.fn();
		render(LocationGroupFix, {
			group: set,
			dismissLabel: 'Leave it',
			ondismiss: vi.fn(),
			onchanged: vi.fn(),
			onmerge,
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Merge these 2' }));
		expect(onmerge).toHaveBeenCalledWith(['a', 'b']);
	});

	it('Merge with another location opens it with the first place ticked, also for one place', async () => {
		const onmerge = vi.fn();
		render(LocationGroupFix, {
			group: empty,
			dismissLabel: 'Leave it',
			ondismiss: vi.fn(),
			onchanged: vi.fn(),
			onmerge,
		});

		expect(screen.queryByRole('button', { name: /Merge these/ })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Merge with another location…' }));
		expect(onmerge).toHaveBeenCalledWith(['e']);
	});
});
