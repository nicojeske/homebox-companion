import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
const device = vi.hoisted(() => ({ isWide: false, isTouch: true, isMouse: false }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));
vi.mock('$lib/api', () => ({ tags: { list: mocks.list, create: mocks.create } }));
vi.mock('$lib/api/tags', () => ({ tags: { list: mocks.list, create: mocks.create } }));

import { tagStore } from '$lib/stores/tags.svelte';
import { RECENT_TAGS_KEY } from '$lib/utils/recentTags';
import TagPicker from './TagPicker.svelte';

const EXISTING = [
	{ id: 't1', name: 'Power-Tools' },
	{ id: 't2', name: 'Kitchen' },
];

async function open(selected = [{ id: 't2', name: 'Kitchen' }]) {
	const onsave = vi.fn();
	const oncancel = vi.fn();
	render(TagPicker, { selected, onsave, oncancel });
	const box = screen.getByRole('combobox', { name: 'Add a tag' });
	await waitFor(() => expect(tagStore.fetched).toBe(true));
	return { box, onsave, oncancel };
}

describe('TagPicker', () => {
	beforeEach(() => {
		localStorage.clear();
		tagStore.clear();
		mocks.list.mockReset().mockResolvedValue(EXISTING);
		mocks.create.mockReset().mockImplementation(async ({ name }) => ({ id: 'new', name }));
	});

	it('resolves "power tools" to the existing Tag with no Create row', async () => {
		const { box, onsave } = await open();
		await fireEvent.input(box, { target: { value: 'power tools' } });
		expect(screen.queryByText(/Create/)).not.toBeInTheDocument();
		await fireEvent.keyDown(box, { key: 'Enter' });
		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
		expect(onsave).toHaveBeenCalledWith(['t2', 't1']);
	});

	it('flags "Powertool" as a near-duplicate with the existing Tag first', async () => {
		const { box } = await open();
		await fireEvent.input(box, { target: { value: 'Powertool' } });
		const options = screen.getAllByRole('option');
		expect(options[0]).toHaveTextContent('Power-Tools');
		expect(options[1]).toHaveTextContent('Create "Powertool"');
		expect(options[1]).toHaveTextContent('already exists · did you mean Power-Tools?');
	});

	it('adds a new Tag as a chip and creates it in Homebox only on save', async () => {
		const { box, onsave } = await open([]);
		await fireEvent.input(box, { target: { value: 'Bicycle' } });
		await fireEvent.keyDown(box, { key: 'Enter' });
		expect(await screen.findByRole('button', { name: 'Remove Bicycle' })).toBeInTheDocument();
		expect(mocks.create).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledWith(['new']));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Bicycle' });
		expect(JSON.parse(localStorage.getItem(RECENT_TAGS_KEY)!)).toEqual([
			{ id: 'new', name: 'Bicycle' },
		]);
	});

	it('creates nothing when a new Tag is discarded with Esc or removed', async () => {
		const { box, onsave, oncancel } = await open([]);
		await fireEvent.input(box, { target: { value: 'Bicycle' } });
		await fireEvent.keyDown(box, { key: 'Enter' });
		await fireEvent.input(box, { target: { value: 'Bicycle' } });
		expect(screen.queryByText(/Create/)).not.toBeInTheDocument();

		await fireEvent.keyDown(box, { key: 'Escape' });

		expect(oncancel).toHaveBeenCalled();
		expect(onsave).not.toHaveBeenCalled();
		expect(mocks.create).not.toHaveBeenCalled();
	});

	it('keeps the picker open with the reason when creating a new Tag fails on save', async () => {
		mocks.create.mockRejectedValue(new Error('down'));
		const { box, onsave } = await open([]);
		await fireEvent.input(box, { target: { value: 'Bicycle' } });
		await fireEvent.keyDown(box, { key: 'Enter' });

		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Could not create "Bicycle"');
		expect(onsave).not.toHaveBeenCalled();
	});

	it('with every recent Tag already a chip, does not claim there are none', async () => {
		localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify([EXISTING[1]]));
		await open();
		expect(screen.queryByText(/No recent tags yet/)).not.toBeInTheDocument();
		expect(screen.getByText('Every recent tag is on. Type to search.')).toBeInTheDocument();
	});

	it('shows Recent Tags with an empty box, and records the picked ones on save', async () => {
		localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify([EXISTING[0]]));
		const { onsave } = await open([]);
		const option = screen.getByRole('option', { name: 'Power-Tools' });
		await fireEvent.click(option);
		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
		expect(onsave).toHaveBeenCalledWith(['t1']);
		expect(JSON.parse(localStorage.getItem(RECENT_TAGS_KEY)!)).toEqual([EXISTING[0]]);
	});

	it('removes the last chip with Backspace in an empty box', async () => {
		const { box } = await open();
		await fireEvent.keyDown(box, { key: 'Backspace' });
		expect(screen.queryByRole('button', { name: 'Remove Kitchen' })).not.toBeInTheDocument();
	});

	it('cancels with Esc without saving', async () => {
		const { box, onsave, oncancel } = await open();
		await fireEvent.keyDown(box, { key: 'Escape' });
		expect(oncancel).toHaveBeenCalled();
		expect(onsave).not.toHaveBeenCalled();
	});

	it('saves on a press outside', async () => {
		const { onsave } = await open();
		await fireEvent.pointerDown(document.body);
		expect(onsave).toHaveBeenCalledWith(['t2']);
	});

	it('in filter mode offers no Create row, only a note when no Tag matches', async () => {
		const onsave = vi.fn();
		render(TagPicker, { selected: [], filter: true, onsave, oncancel: vi.fn() });
		const box = screen.getByRole('combobox', { name: 'Add a tag' });
		await waitFor(() => expect(tagStore.fetched).toBe(true));
		await fireEvent.input(box, { target: { value: 'Bicycle' } });
		expect(screen.queryByText(/Create/)).not.toBeInTheDocument();
		expect(screen.getByText(/No tag matches/)).toBeInTheDocument();
		await fireEvent.input(box, { target: { value: 'power tools' } });
		await fireEvent.keyDown(box, { key: 'Enter' });
		await fireEvent.click(screen.getByRole('button', { name: 'Apply tags' }));
		expect(onsave).toHaveBeenCalledWith(['t1']);
	});

	describe('staying in view', () => {
		const scrollIntoView = vi.fn();

		beforeEach(() => {
			device.isWide = false;
			scrollIntoView.mockReset();
			Element.prototype.scrollIntoView = scrollIntoView;
			return () => Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
		});

		it('scrolls itself, suggestions included, into view on opening and on typing', async () => {
			const { box } = await open();
			expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
			const picker = scrollIntoView.mock.contexts[0] as HTMLElement;
			expect(picker).toContainElement(box);

			scrollIntoView.mockClear();
			await fireEvent.input(box, { target: { value: 'power' } });
			expect(scrollIntoView).toHaveBeenCalled();
			expect(picker).toContainElement(screen.getAllByRole('option')[0]);
		});

		it('leaves the scroll position alone in the wide layout', async () => {
			device.isWide = true;
			const { box } = await open();
			await fireEvent.input(box, { target: { value: 'power' } });
			expect(scrollIntoView).not.toHaveBeenCalled();
		});
	});
});
