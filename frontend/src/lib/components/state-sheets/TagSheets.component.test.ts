import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock('$lib/api', () => ({ tags: { list: mocks.list, create: mocks.create } }));
vi.mock('$lib/api/tags', () => ({ tags: { list: mocks.list, create: mocks.create } }));

import { tagStore } from '$lib/stores/tags.svelte';
import AddTagSheet from './AddTagSheet.svelte';
import RemoveTagSheet from './RemoveTagSheet.svelte';

describe('AddTagSheet', () => {
	beforeEach(() => {
		localStorage.clear();
		tagStore.clear();
		mocks.list.mockReset().mockResolvedValue([
			{ id: 't1', name: 'Tools' },
			{ id: 't2', name: 'Kitchen' },
		]);
		mocks.create.mockReset().mockImplementation(async ({ name }) => ({ id: 'new', name }));
	});

	it('picks one existing Tag and hands it over with its name', async () => {
		const onpick = vi.fn().mockResolvedValue(true);
		render(AddTagSheet, { open: true, itemName: '12 items', onpick });
		await waitFor(() => expect(tagStore.fetched).toBe(true));

		const box = screen.getByRole('combobox', { name: 'Add a tag' });
		await fireEvent.input(box, { target: { value: 'kitchen' } });
		await fireEvent.keyDown(box, { key: 'Enter' });

		await waitFor(() => expect(onpick).toHaveBeenCalledWith({ id: 't2', name: 'Kitchen' }));
	});

	it('creates a new Tag from the picker and hands that over', async () => {
		const onpick = vi.fn().mockResolvedValue(true);
		render(AddTagSheet, { open: true, itemName: '12 items', onpick });
		await waitFor(() => expect(tagStore.fetched).toBe(true));

		const box = screen.getByRole('combobox', { name: 'Add a tag' });
		await fireEvent.input(box, { target: { value: 'Garden' } });
		await fireEvent.keyDown(box, { key: 'Enter' });

		await waitFor(() => expect(onpick).toHaveBeenCalledWith({ id: 'new', name: 'Garden' }));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Garden' });
	});
});

describe('RemoveTagSheet', () => {
	const tags = [
		{ id: 't2', name: 'Kitchen', count: 7 },
		{ id: 't1', name: 'Tools', count: 1 },
	];

	it('lists each Tag on the selection with "on n"', () => {
		render(RemoveTagSheet, { open: true, itemName: '8 items', tags, onpick: vi.fn() });

		const rows = screen
			.getAllByRole('button')
			.map((b) => b.textContent?.replace(/\s+/g, ' ').trim());
		expect(rows).toContain('Kitchen on 7');
		expect(rows).toContain('Tools on 1');
	});

	it('hands over the chosen Tag', async () => {
		const onpick = vi.fn();
		render(RemoveTagSheet, { open: true, itemName: '8 items', tags, onpick });

		await fireEvent.click(screen.getByRole('button', { name: /Tools/ }));

		expect(onpick).toHaveBeenCalledWith({ id: 't1', name: 'Tools' });
	});

	it('says so when the selection has no Tags', () => {
		render(RemoveTagSheet, { open: true, itemName: '2 items', tags: [], onpick: vi.fn() });
		expect(screen.getByText('None of these items has a tag.')).toBeInTheDocument();
	});
});
