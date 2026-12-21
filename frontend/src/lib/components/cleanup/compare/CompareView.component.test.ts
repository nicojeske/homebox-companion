import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	add: vi.fn(),
	remove: vi.fn(),
	keep: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: { get: mocks.get, getThumbnail: vi.fn(async () => ({ url: 'blob:x', revoke: () => {} })) },
}));
vi.mock('$lib/api/cleanup', () => ({
	cleanup: { dismissals: { add: mocks.add, remove: mocks.remove }, keep: mocks.keep },
}));
vi.mock('$lib/cleanup/counts.svelte', () => ({ cleanupCounts: { refresh: vi.fn() } }));
vi.mock('$lib/services/itemStateChange', () => ({ refreshAfterItemWrite: vi.fn() }));
vi.mock('$lib/services/undoableToast', () => ({ undoableToast: vi.fn() }));
const { device } = vi.hoisted(() => ({ device: { isWide: true } }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));

import CompareView from './CompareView.svelte';

const item = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	name: 'USB-C Kabel',
	description: null,
	assetId: null,
	manufacturer: null,
	modelNumber: null,
	serialNumber: null,
	notes: null,
	parent: { id: 'l', name: 'Garage' },
	tags: [],
	fields: [],
	attachments: [],
	thumbnailId: null,
	...over,
});

beforeEach(() => {
	device.isWide = true;
	mocks.get.mockReset();
	mocks.add.mockReset().mockResolvedValue({});
	mocks.remove.mockReset().mockResolvedValue({});
	mocks.keep.mockReset();
	const all = ['a', 'b', 'c', 'd', 'e'].map((id) =>
		item(id, id === 'a' ? { notes: 'mine' } : id === 'c' ? { notes: 'sea' } : {})
	);
	mocks.get.mockImplementation(async (id: string) => all.find((i) => i.id === id));
});

describe('CompareView', () => {
	it('shows a column per item with the differing values highlighted', async () => {
		render(CompareView, { ids: ['a', 'b', 'c'] });
		expect(await screen.findAllByRole('button', { name: 'Keep this one' })).toHaveLength(3);
		const notes = document.querySelectorAll('[data-field="notes"]');
		expect(notes).toHaveLength(3);
		expect([...notes].every((n) => n.getAttribute('data-differs') === 'true')).toBe(true);
		expect(document.querySelector('[data-field="name"]')?.getAttribute('data-differs')).toBe(
			'false'
		);
	});

	it('Not this one on one of five leaves four', async () => {
		render(CompareView, { ids: ['a', 'b', 'c', 'd', 'e'] });
		const buttons = await screen.findAllByRole('button', { name: 'Not this one' });
		await fireEvent.click(buttons[2]);
		await waitFor(() =>
			expect(screen.getAllByRole('button', { name: 'Not this one' })).toHaveLength(4)
		);
		expect(mocks.add).toHaveBeenCalledOnce();
	});

	it('marks a value to take after Keep this one, then shows it in the summary', async () => {
		render(CompareView, { ids: ['a', 'b', 'c'] });
		await fireEvent.click((await screen.findAllByRole('button', { name: 'Keep this one' }))[0]);
		await fireEvent.click(screen.getByRole('button', { name: 'Take Notes from USB-C Kabel' }));
		const summary = await screen.findByLabelText('Keep summary');
		expect(summary.textContent).toContain('Take Notes from');
		expect(summary.textContent).toContain('Then delete');
	});

	const steps = (failed?: string) =>
		['attachments', 'asset_ids', 'write', 'delete'].map((step) => ({
			step,
			status: failed === step ? 'failed' : 'done',
			detail: failed === step ? 'Homebox is busy' : '',
			copied: [],
		}));

	it('Delete B and C writes the keep and tells the host', async () => {
		mocks.keep.mockResolvedValue({ ok: true, steps: steps() });
		const onkept = vi.fn();
		render(CompareView, { ids: ['a', 'b', 'c'], onkept });
		await fireEvent.click((await screen.findAllByRole('button', { name: 'Keep this one' }))[0]);
		await fireEvent.click(await screen.findByRole('button', { name: /^Delete / }));
		await waitFor(() => expect(onkept).toHaveBeenCalledWith('a'));
		expect(mocks.keep).toHaveBeenCalledWith(
			expect.objectContaining({ keptId: 'a', deleteIds: ['b', 'c'] })
		);
	});

	it('a failed step is named and Retry sends the keep again', async () => {
		mocks.keep
			.mockResolvedValueOnce({ ok: false, steps: steps('write') })
			.mockResolvedValueOnce({ ok: true, steps: steps() });
		const onkept = vi.fn();
		render(CompareView, { ids: ['a', 'b', 'c'], onkept });
		await fireEvent.click((await screen.findAllByRole('button', { name: 'Keep this one' }))[0]);
		await fireEvent.click(await screen.findByRole('button', { name: /^Delete / }));
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain('writing the kept item');
		expect(alert.textContent).toContain('Homebox is busy');
		expect(onkept).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(onkept).toHaveBeenCalledWith('a'));
		expect(mocks.keep.mock.calls[1][0].done).toEqual(['attachments', 'asset_ids', 'delete']);
	});

	it('highlights differing Tags and Attachments, and shows every photo of a column', async () => {
		const photo = (id: string) => ({ id, title: id, type: 'photo', primary: false });
		const rich = [
			item('a', { tags: [{ id: 't', name: 'Cables' }], attachments: [photo('p1'), photo('p2')] }),
			item('b'),
		];
		mocks.get.mockImplementation(async (id: string) => rich.find((i) => i.id === id));
		render(CompareView, { ids: ['a', 'b'] });
		await screen.findAllByRole('button', { name: 'Keep this one' });
		expect(document.querySelector('[data-field="tags"]')?.getAttribute('data-differs')).toBe(
			'true'
		);
		expect(document.querySelector('[data-field="attachments"]')?.getAttribute('data-differs')).toBe(
			'true'
		);
		expect(screen.getAllByRole('list', { name: 'Photos of USB-C Kabel' })[0].children).toHaveLength(
			2
		);
		expect(document.querySelectorAll('[data-field="attachments"]')[0].textContent).toContain('2');
	});

	describe('on the phone', () => {
		beforeEach(() => {
			device.isWide = false;
		});

		it('shows two columns: the first stays on the left, the right one steps through the rest', async () => {
			render(CompareView, { ids: ['a', 'b', 'c', 'd'] });
			await screen.findAllByRole('button', { name: 'Keep this one' });
			expect(screen.getAllByRole('button', { name: 'Keep this one' })).toHaveLength(2);
			const notes = () =>
				[...document.querySelectorAll('[data-field="notes"]')].map((n) => n.textContent);
			expect(notes()[0]).toContain('mine');
			expect(notes()[1]).not.toContain('sea');
			await fireEvent.click(screen.getByRole('button', { name: 'Next item' }));
			expect(notes()[0]).toContain('mine');
			expect(notes()[1]).toContain('sea');
			expect(screen.getByText('3 of 4')).toBeTruthy();
		});

		it('keeps the kept column on the left', async () => {
			render(CompareView, { ids: ['a', 'b', 'c'] });
			await screen.findAllByRole('button', { name: 'Keep this one' });
			await fireEvent.click(screen.getByRole('button', { name: 'Next item' }));
			await fireEvent.click(screen.getAllByRole('button', { name: 'Keep this one' })[1]);
			const notes = [...document.querySelectorAll('[data-field="notes"]')].map(
				(n) => n.textContent
			);
			expect(notes[0]).toContain('sea');
		});
	});
});
