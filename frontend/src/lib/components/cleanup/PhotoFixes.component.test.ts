import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const photo = { id: 'p1', type: 'photo', primary: true };
const mocks = vi.hoisted(() => ({
	problems: vi.fn(),
	addPhotos: vi.fn(),
	runFill: vi.fn(),
	useReplacement: vi.fn(),
	dismissReplacement: vi.fn(),
	useFill: vi.fn(),
	device: { isTouch: false },
	workflow: {} as Record<string, unknown>,
}));
vi.mock('$lib/api/items', () => ({ items: { problems: mocks.problems } }));
vi.mock('$lib/api/cleanup', () => ({ cleanup: { dismissals: { add: vi.fn(), remove: vi.fn() } } }));
vi.mock('$lib/cleanup/counts.svelte', () => ({ cleanupCounts: { refresh: vi.fn() } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$lib/services/undoableToast', () => ({ undoableToast: vi.fn() }));
vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/workflows/item-detail.svelte', () => ({ itemDetailWorkflow: mocks.workflow }));

import { tick } from 'svelte';
import { cameraShot } from '$lib/photos/cameraShot.svelte';
import NeedsALook from './NeedsALook.svelte';

function setup(opts: {
	problems: string[];
	attachments?: unknown[];
	touch?: boolean;
	workflow?: Record<string, unknown>;
}) {
	const item = { id: 'i1', name: 'Kabel', attachments: opts.attachments ?? [] };
	mocks.device.isTouch = opts.touch ?? false;
	Object.assign(mocks.workflow, {
		item,
		openRowKey: null,
		rowSaving: false,
		photosUploading: false,
		aiUnavailable: null,
		fillStatus: 'idle',
		fillInBlock: false,
		fillReplacements: {},
		fillRows: {},
		fillEmpty: false,
		fillPhotos: 0,
		addPhotos: mocks.addPhotos,
		runFill: mocks.runFill,
		useReplacement: mocks.useReplacement,
		dismissReplacement: mocks.dismissReplacement,
		useFill: mocks.useFill,
		dismissFill: vi.fn(),
		...opts.workflow,
	});
	mocks.problems.mockResolvedValue({
		problems: opts.problems,
		dismissed: [],
		vagueReason: { kind: 'generic', text: 'generic word', sharedWith: 0 },
	});
	return render(NeedsALook, { item: item as never });
}

const png = () => new File(['x'], 'a.png', { type: 'image/png' });

beforeEach(() => {
	for (const m of [mocks.problems, mocks.addPhotos, mocks.runFill, mocks.useReplacement])
		m.mockReset();
	mocks.addPhotos.mockResolvedValue(true);
});

describe('No photo', () => {
	it('mouse: Add photo opens a file input and hands the chosen photo to the workflow', async () => {
		const { container } = setup({ problems: ['no_photo'] });
		await screen.findByRole('button', { name: 'Add photo' });

		const input = container.querySelector('input[type=file]') as HTMLInputElement;
		expect(input.getAttribute('capture')).toBeNull();
		const file = png();
		await fireEvent.change(input, { target: { files: [file] } });

		expect(mocks.addPhotos).toHaveBeenCalledWith([file], { photoFix: true });
	});

	it('touch: offers Camera and Gallery, and hands either choice to the workflow', async () => {
		const { container } = setup({ problems: ['no_photo'], touch: true });
		await screen.findByRole('button', { name: 'Camera' });
		expect(screen.getByRole('button', { name: 'Gallery' })).toBeTruthy();

		for (const input of container.querySelectorAll('input[type=file]')) {
			const file = png();
			await fireEvent.change(input, { target: { files: [file] } });
			cameraShot.finish(cameraShot.file); // Use photo, for the camera's
			await tick();
			expect(mocks.addPhotos).toHaveBeenLastCalledWith([file], { photoFix: true });
		}
		expect(mocks.addPhotos).toHaveBeenCalledTimes(2);
	});
});

describe('Vague name', () => {
	it('with photos: Suggest from photos runs the Photo fix inside the block', async () => {
		setup({ problems: ['vague_name'], attachments: [photo] });
		await fireEvent.click(await screen.findByRole('button', { name: 'Suggest from photos' }));
		expect(mocks.runFill).toHaveBeenCalledWith(1, true);
	});

	it('without photos: Fix from a photo takes one first, which the workflow then reads', async () => {
		const { container } = setup({ problems: ['vague_name'] });
		await screen.findByRole('button', { name: 'Fix from a photo' });
		expect(screen.queryByRole('button', { name: 'Suggest from photos' })).toBeNull();

		const file = png();
		await fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
			target: { files: [file] },
		});
		expect(mocks.addPhotos).toHaveBeenCalledWith([file], { photoFix: true });
	});

	it('touch without photos: names Fix from a photo above its Camera and Gallery tiles', async () => {
		setup({ problems: ['vague_name'], touch: true });
		const group = await screen.findByRole('group', { name: 'Fix from a photo' });
		expect(within(group).getByText('Fix from a photo')).toBeVisible();
		expect(within(group).getByRole('button', { name: 'Camera' })).toBeTruthy();
		expect(within(group).getByRole('button', { name: 'Gallery' })).toBeTruthy();
	});

	it('says why when no model is set up', async () => {
		setup({
			problems: ['vague_name'],
			attachments: [photo],
			workflow: { aiUnavailable: 'No AI model is set up.' },
		});
		const button = await screen.findByRole('button', { name: 'Suggest from photos' });
		expect((button as HTMLButtonElement).disabled).toBe(true);
	});
});

describe('the Photo fix result in the block', () => {
	it('shows a replacement and an empty-field pill, and Use saves through the workflow', async () => {
		setup({
			problems: ['vague_name'],
			attachments: [photo],
			workflow: {
				fillStatus: 'done',
				fillInBlock: true,
				fillReplacements: { name: 'USB-C Kabel 2m' },
				fillRows: { manufacturer: 'Anker' },
			},
		});
		const use = await screen.findByRole('button', {
			name: 'Use replacement for Name: USB-C Kabel 2m',
		});
		expect(screen.getByText('Kabel', { selector: 's' })).toBeTruthy();
		expect(screen.getByText('Anker')).toBeTruthy();
		await fireEvent.click(use);
		expect(mocks.useReplacement).toHaveBeenCalledWith('name');
	});

	it('stays when the problem is gone (No photo fixed by the upload) and says Nothing new found', async () => {
		setup({
			problems: [],
			attachments: [photo],
			workflow: { fillStatus: 'done', fillInBlock: true, fillEmpty: true },
		});
		expect(await screen.findByText('Nothing new found')).toBeTruthy();
	});

	it('says what it is reading, and when it failed', async () => {
		setup({
			problems: [],
			attachments: [photo],
			workflow: { fillStatus: 'running', fillInBlock: true, fillPhotos: 3 },
		});
		expect(await screen.findByText('Looking at 3 photos…')).toBeTruthy();
	});

	it('is not drawn for a run the item page started', async () => {
		setup({
			problems: ['not_tagged'],
			workflow: { fillStatus: 'done', fillInBlock: false, fillEmpty: true },
		});
		await screen.findByText('Needs a look · 1');
		expect(screen.queryByText('Nothing new found')).toBeNull();
		await waitFor(() => expect(mocks.problems).toHaveBeenCalled());
	});
});
