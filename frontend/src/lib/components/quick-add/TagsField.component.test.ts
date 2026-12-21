import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock('$lib/api', () => ({ tags: { list: mocks.list, create: mocks.create } }));
vi.mock('$lib/api/tags', () => ({ tags: { list: mocks.list, create: mocks.create } }));

import { tagStore } from '$lib/stores/tags.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import TagsField from './TagsField.svelte';

const EXISTING = [
	{ id: 't1', name: 'Pens' },
	{ id: 't2', name: 'Pencils' },
];

beforeEach(() => {
	localStorage.clear();
	tagStore.clear();
	mocks.list.mockReset().mockResolvedValue(EXISTING);
	mocks.create.mockReset().mockImplementation(async ({ name }) => ({ id: 'n1', name }));
});

describe('TagsField: AI Tags (#116)', () => {
	it('shows an AI Tag with the AI chip and an offer as a dashed "+ Tag" chip, creating nothing', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Pens', 'Fineliner'], EXISTING);
		render(TagsField, { form });
		const tags = screen.getByRole('list', { name: 'Tags' });
		expect(within(tags).getByText('Pens')).toBeInTheDocument();
		expect(within(tags).getByTestId('source-chip')).toHaveTextContent('AI');
		expect(screen.getByRole('button', { name: 'Fineliner' })).toBeInTheDocument();
		expect(mocks.create).not.toHaveBeenCalled();
	});

	it('accepting an offer goes through the picker Create and ends as a Tag', async () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Fineliner' }));
		const create = await screen.findByText(/Create/);
		expect(mocks.create).not.toHaveBeenCalled();
		await fireEvent.click(create);
		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
		await waitFor(() => expect(form.tags).toEqual([{ id: 'n1', name: 'Fineliner' }]));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Fineliner' });
		expect(form.tagOffers).toEqual([]);
	});

	it('flags a near-duplicate of an existing Tag when accepting', async () => {
		const form = new QuickAddForm();
		form.setTags([{ id: 'x', name: 'Office' }]);
		form.offerAiTags(['Pen'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Pen' }));
		const options = await screen.findAllByRole('option');
		expect(options[0]).toHaveTextContent('Pens');
		const create = options.find((o) => o.textContent?.includes('Create "Pen"'));
		expect(create).toHaveTextContent('did you mean Pens?');
	});

	it('x dismisses an offer', async () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss suggested tag Fineliner' }));
		expect(form.tagOffers).toEqual([]);
	});
});
