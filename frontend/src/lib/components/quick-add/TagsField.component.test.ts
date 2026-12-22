import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock('$lib/api', () => ({ tags: { list: mocks.list, create: mocks.create } }));
vi.mock('$lib/api/tags', () => ({ tags: { list: mocks.list, create: mocks.create } }));

import { tagStore } from '$lib/stores/tags.svelte';
import { uiStore } from '$lib/stores/ui.svelte';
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

	it('one tap creates a new offered Tag and adds it with the AI chip', async () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Fineliner' }));
		await waitFor(() => expect(form.tags).toEqual([{ id: 'n1', name: 'Fineliner' }]));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Fineliner' });
		expect(tagStore.tags).toContainEqual({ id: 'n1', name: 'Fineliner' });
		expect(screen.getByTestId('source-chip')).toHaveTextContent('AI');
		expect(screen.queryByRole('list', { name: 'Suggested tags' })).not.toBeInTheDocument();
		expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
	});

	it('a failed create shows an error toast and keeps the offer', async () => {
		mocks.create.mockRejectedValueOnce(new Error('down'));
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Fineliner' }));
		await waitFor(() =>
			expect(uiStore.toasts.map((t) => t.message)).toContain(
				'Could not add the tag "Fineliner". Try again.'
			)
		);
		expect(screen.getByRole('button', { name: 'Fineliner' })).toBeEnabled();
		expect(form.tags).toEqual([]);
	});

	it('stacks the label above the value below 1024px', () => {
		render(TagsField, { form: new QuickAddForm() });
		const line = screen.getByText('Tags').parentElement!;
		expect(line.className).toContain('grid-cols-1');
		expect(line.className).toContain('lg:grid-cols-[120px_minmax(0,1fr)]');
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

	it('while a tapped offer is being created, Tags still opens the picker and its save keeps the new Tag', async () => {
		let finish: (tag: { id: string; name: string }) => void = () => {};
		mocks.create.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Fineliner' }));
		await waitFor(() => expect(mocks.create).toHaveBeenCalled());
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Tags: none' }));
		expect(await screen.findByRole('combobox', { name: 'Add a tag' })).toBeInTheDocument();
		finish({ id: 'n1', name: 'Fineliner' });
		await waitFor(() => expect(form.tags).toEqual([{ id: 'n1', name: 'Fineliner' }]));
		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
		await waitFor(() => expect(screen.queryByRole('combobox')).not.toBeInTheDocument());
		expect(form.tags).toEqual([{ id: 'n1', name: 'Fineliner' }]);
		expect(form.isAiTag('n1')).toBe(true);
	});

	it('a near-duplicate tapped while another offer is being created opens the picker', async () => {
		mocks.create.mockImplementationOnce(() => new Promise(() => {}));
		const form = new QuickAddForm();
		form.setTags([{ id: 'x', name: 'Office' }]);
		form.offerAiTags(['Fineliner', 'Pen'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Fineliner' }));
		await waitFor(() => expect(mocks.create).toHaveBeenCalled());
		await fireEvent.click(screen.getByRole('button', { name: 'Pen' }));
		const options = await screen.findAllByRole('option');
		expect(options[0]).toHaveTextContent('Pens');
	});

	it('cuts a long offered name short instead of widening the page', () => {
		const long = 'Zq'.repeat(150);
		const form = new QuickAddForm();
		form.offerAiTags([long], EXISTING);
		render(TagsField, { form });
		const chip = screen.getByRole('button', { name: long });
		expect(chip).toHaveClass('max-w-full');
		expect(within(chip).getByText(long)).toHaveClass('truncate');
	});

	it('x dismisses an offer', async () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], EXISTING);
		render(TagsField, { form });
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss suggested tag Fineliner' }));
		expect(form.tagOffers).toEqual([]);
	});
});
