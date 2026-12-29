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
	const { unmount } = render(TagPicker, { selected, onsave, oncancel });
	const box = screen.getByRole('combobox', { name: 'Add a tag' });
	await waitFor(() => expect(tagStore.fetched).toBe(true));
	return { box, onsave, oncancel, unmount };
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

	it('with every recent Tag already a chip, offers the others', async () => {
		localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify([EXISTING[1]]));
		await open();
		expect(screen.queryByText(/No recent tags yet/)).not.toBeInTheDocument();
		expect(screen.getByRole('option', { name: 'Power-Tools' })).toBeInTheDocument();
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

	it('on a new device shows Most used, by number of items', async () => {
		mocks.list.mockResolvedValue([
			{ id: 't1', name: 'Power-Tools', itemCount: 2 },
			{ id: 't2', name: 'Kitchen', itemCount: 9 },
			{ id: 't3', name: 'Garden', itemCount: 5 },
		]);
		await open([]);
		expect(screen.getByText('Most used')).toBeInTheDocument();
		expect(screen.queryByText('Recent')).not.toBeInTheDocument();
		expect(screen.getAllByRole('option').map((o) => o.textContent?.trim())).toEqual([
			'Kitchen',
			'Garden',
			'Power-Tools',
		]);
	});

	it('asks again when it opens while the server had no counts yet', async () => {
		const tags = (counts: number[]) => [
			{ id: 't1', name: 'Garden', itemCount: counts[0] },
			{ id: 't2', name: 'Kitchen', itemCount: counts[1] },
		];
		mocks.list.mockResolvedValueOnce(tags([0, 0])).mockResolvedValue(tags([2, 9]));
		await tagStore.fetchTags();
		const { unmount } = await open([]);
		await waitFor(() =>
			expect(screen.getAllByRole('option').map((o) => o.textContent?.trim())).toEqual([
				'Kitchen',
				'Garden',
			])
		);
		expect(mocks.list).toHaveBeenCalledTimes(2);

		// Counted now: later openings use what is known.
		unmount();
		await open([]);
		expect(mocks.list).toHaveBeenCalledTimes(2);
	});

	it('fills Recent up to 8 with Most used, no Tag twice and no chosen one', async () => {
		const all = Array.from({ length: 12 }, (_, i) => ({
			id: `t${i}`,
			name: `Tag ${String(i).padStart(2, '0')}`,
			itemCount: 100 - i,
		}));
		mocks.list.mockResolvedValue(all);
		localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify([all[5], all[1]]));
		await open([all[0]]);
		expect(screen.getByText('Recent')).toBeInTheDocument();
		expect(screen.getByText('Most used')).toBeInTheDocument();
		expect(screen.getAllByRole('option').map((o) => o.textContent?.trim())).toEqual([
			'Tag 05',
			'Tag 01',
			'Tag 02',
			'Tag 03',
			'Tag 04',
			'Tag 06',
			'Tag 07',
			'Tag 08',
		]);
	});

	it('shows a recent Tag under its current name', async () => {
		localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify([{ id: 't1', name: 'Old name' }]));
		await open([]);
		expect(screen.getByRole('option', { name: 'Power-Tools' })).toBeInTheDocument();
	});

	it('says there are no recent tags only when there are no tags at all', async () => {
		mocks.list.mockResolvedValue([]);
		await open([]);
		expect(screen.getByText('No recent tags yet. Type to search.')).toBeInTheDocument();
	});

	it('says so when every tag is already chosen', async () => {
		await open(EXISTING);
		expect(screen.queryByText(/No recent tags yet/)).not.toBeInTheDocument();
		expect(screen.getByText('Every tag is on. Type to search.')).toBeInTheDocument();
	});

	it('shows the keyboard hint only on a mouse device', async () => {
		await open();
		expect(screen.queryByText(/Esc cancels/)).not.toBeInTheDocument();
		device.isMouse = true;
		render(TagPicker, { selected: [], onsave: vi.fn(), oncancel: vi.fn() });
		expect(screen.getByText('Enter adds · Backspace removes · Esc cancels')).toBeInTheDocument();
		device.isMouse = false;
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

	it('keeps a name still typed when it closes: the existing Tag, whatever its case', async () => {
		const { box, onsave } = await open();
		await fireEvent.input(box, { target: { value: 'power tools' } });
		await fireEvent.pointerDown(document.body);
		await waitFor(() => expect(onsave).toHaveBeenCalledWith(['t2', 't1']));
		expect(mocks.create).not.toHaveBeenCalled();
	});

	it('creates a new name still typed on a press outside, and drops it on Esc', async () => {
		const { box, onsave, unmount } = await open();
		await fireEvent.input(box, { target: { value: 'Kitchen stuff' } });
		await fireEvent.pointerDown(document.body);
		await waitFor(() => expect(onsave).toHaveBeenCalledWith(['t2', 'new']));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Kitchen stuff' });
		unmount();

		mocks.create.mockClear();
		const second = await open();
		await fireEvent.input(second.box, { target: { value: 'Attic things' } });
		await fireEvent.keyDown(second.box, { key: 'Escape' });
		expect(mocks.create).not.toHaveBeenCalled();
		expect(second.onsave).not.toHaveBeenCalled();
	});

	it('in one-Tag mode a press outside never takes the typed text; the check does', async () => {
		const onsave = vi.fn();
		render(TagPicker, { selected: [], single: true, onsave, oncancel: vi.fn() });
		const box = screen.getByRole('combobox', { name: 'Add a tag' });
		await waitFor(() => expect(tagStore.fetched).toBe(true));
		await fireEvent.input(box, { target: { value: 'Kitch' } });
		await fireEvent.pointerDown(document.body);
		expect(onsave).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Save tags' }));
		await waitFor(() => expect(onsave).toHaveBeenCalledWith(['new']));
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
