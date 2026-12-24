import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ isTouch: true, isMouse: false, isWide: false }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));

// jsdom has no canvas: the editor's decode and encode are faked at its browser boundary.
const canvas = vi.hoisted(() => ({
	decodePhoto: vi.fn(),
	drawPreview: vi.fn(),
	encodePhoto: vi.fn(),
}));
vi.mock('$lib/components/photo-edit/photoCanvas', () => canvas);
vi.mock('$app/state', () => import('$lib/components/shelf/tests/pageState.svelte'));
vi.mock('$app/navigation', () => ({
	pushState: (_url: string, state: App.PageState) => (page.state = state),
	beforeNavigate: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: toast }));

import { page } from '$lib/components/shelf/tests/pageState.svelte';
import { cameraShot } from '$lib/photos/cameraShot.svelte';
import { QuickAddPhotos } from '$lib/workflows/quickAddPhotos.svelte';
import type { PhotoCrops } from './fieldsSession';
import PhotosField from './PhotosField.svelte';

const jpeg = (name: string) => new File([name], name, { type: 'image/jpeg' });

let photos: QuickAddPhotos;

function setup(...names: string[]) {
	photos = new QuickAddPhotos();
	photos.add(names.map(jpeg));
	return render(PhotosField, { props: { photos } });
}

/** The file the big photo shows. */
function bigPhoto(): string {
	const img = within(screen.getByTestId('big-photo')).getByRole('img');
	return img.getAttribute('src')!.replace('blob:', '');
}

beforeEach(() => {
	device.isTouch = true;
	device.isMouse = false;
	device.isWide = false;
	vi.clearAllMocks();
	URL.createObjectURL = (blob: Blob | MediaSource) => `blob:${(blob as File).name}`;
	URL.revokeObjectURL = () => {};
	canvas.decodePhoto.mockResolvedValue({ source: {}, width: 400, height: 300, close: vi.fn() });
	canvas.encodePhoto.mockImplementation(
		async (_photo, _plan, type: string) => new Blob(['edited'], { type })
	);
});

describe('PhotosField on the phone: the big photo', () => {
	it('shows the primary photo big; tapping a thumb shows that one without making it primary', async () => {
		setup('a.jpg', 'b.jpg');
		expect(bigPhoto()).toBe('a.jpg');
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ }));
		expect(bigPhoto()).toBe('b.jpg');
		expect(photos.primary?.file.name).toBe('a.jpg');
	});

	it('offers Make primary only for a photo that is not primary', async () => {
		setup('a.jpg', 'b.jpg');
		expect(screen.queryByRole('button', { name: 'Make primary' })).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Make primary' }));
		expect(photos.items.map((p) => p.file.name)).toEqual(['b.jpg', 'a.jpg']);
		expect(bigPhoto()).toBe('b.jpg');
		expect(screen.queryByRole('button', { name: 'Make primary' })).not.toBeInTheDocument();
	});

	it("Crop & rotate saves the edited copy in the photo's place, still viewed and not primary", async () => {
		setup('a.jpg', 'b.jpg', 'c.jpg');
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		const editor = await screen.findByRole('dialog', { name: 'Crop & rotate' });
		await fireEvent.click(await within(editor).findByRole('button', { name: 'Save' }));
		await waitFor(() =>
			expect(screen.queryByRole('dialog', { name: 'Crop & rotate' })).not.toBeInTheDocument()
		);
		const [, second] = photos.items;
		expect(photos.items).toHaveLength(3);
		expect(photos.primary?.file.name).toBe('a.jpg');
		expect(second.file.name).toBe('b.jpg');
		await expect(second.file.text()).resolves.toBe('edited');
		expect(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	});

	it('Cancel and Esc leave the photo as it was, and Esc goes no further than the editor', async () => {
		const outside = vi.fn();
		window.addEventListener('keydown', outside);
		setup('a.jpg');
		const before = photos.primary;
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		const editor = await screen.findByRole('dialog', { name: 'Crop & rotate' });
		await fireEvent.keyDown(editor, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		expect(outside).not.toHaveBeenCalled();
		expect(photos.primary).toBe(before);
		window.removeEventListener('keydown', outside);
	});

	it('removing the viewed photo falls back to the primary', async () => {
		setup('a.jpg', 'b.jpg', 'c.jpg');
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 3 \(c.jpg\)/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Remove photo 3 (c.jpg)' }));
		expect(photos.items.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg']);
		expect(bigPhoto()).toBe('a.jpg');
	});

	it('with no photos shows the Camera and Gallery tiles at full size; a photo taken shows big', async () => {
		const { container } = setup();
		expect(screen.queryByTestId('big-photo')).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Camera' })).toHaveClass('flex-1');
		expect(screen.getByRole('button', { name: 'Gallery' })).toHaveClass('flex-1');
		const camera = container.querySelector<HTMLInputElement>('input[capture]')!;
		await fireEvent.change(camera, { target: { files: [jpeg('shot.jpg')] } });
		expect(photos.items).toHaveLength(0); // waits in Crop & rotate
		cameraShot.finish(cameraShot.file);
		await screen.findByTestId('big-photo');
		expect(bigPhoto()).toBe('shot.jpg');
		expect(screen.getByRole('button', { name: 'Camera' })).toHaveClass('size-20');
	});
});

describe('PhotosField on the phone: the big photo once the AI has read the photos', () => {
	it('shrinks into its thumbnail; a tap on it brings the big photo back with its actions', async () => {
		setup('a.jpg', 'b.jpg');
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ }));
		photos.shrink();
		await waitFor(() => expect(screen.queryByTestId('big-photo')).not.toBeInTheDocument());
		expect(screen.queryByRole('button', { name: 'Crop & rotate' })).not.toBeInTheDocument();
		const thumb = screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ });
		expect(thumb).toHaveAttribute('aria-pressed', 'false');
		expect(screen.getByRole('button', { name: 'Camera' })).toBeInTheDocument();
		await fireEvent.click(thumb);
		expect(bigPhoto()).toBe('b.jpg');
		for (const name of ['Make primary', 'Crop & rotate', 'Remove photo 2 (b.jpg)'])
			expect(screen.getByRole('button', { name })).toBeInTheDocument();
	});

	it('wide: nothing shrinks', () => {
		device.isWide = true;
		setup('a.jpg');
		photos.shrink();
		expect(screen.getByRole('button', { name: 'Crop & rotate' })).toBeInTheDocument();
	});
});

describe('PhotosField wide', () => {
	beforeEach(() => {
		device.isWide = true;
	});

	it('Crop & rotate works on the primary and keeps it primary', async () => {
		setup('a.jpg', 'b.jpg');
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(photos.items.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg']);
		await expect(photos.primary!.file.text()).resolves.toBe('edited');
	});

	it('a tap on a thumbnail still makes it primary', async () => {
		setup('a.jpg', 'b.jpg');
		await fireEvent.click(screen.getByRole('button', { name: /^Make photo 2 \(b.jpg\) primary/ }));
		expect(photos.primary?.file.name).toBe('b.jpg');
	});
});

describe('PhotosField with remembered crops', () => {
	const edit = {
		rotation: { quarterTurns: 0, straighten: 0 },
		crop: { x: 0, y: 0, width: 120, height: 80 },
	};

	/** `crop.jpg` is a crop of `whole.jpg`; `b.jpg` is an ordinary photo. */
	function withCrop(over: Partial<PhotoCrops> = {}) {
		photos = new QuickAddPhotos();
		photos.add(['crop.jpg', 'b.jpg'].map(jpeg));
		const crops: PhotoCrops = {
			isCrop: (photo) => photo.file.name === 'crop.jpg',
			source: async (photo) =>
				crops.isCrop(photo) ? { file: jpeg('whole.jpg'), edit } : { file: photo.file, edit: null },
			save: vi.fn((photo, file) => photos.replace(photo.id, file)),
			useWhole: async (photo) => photos.replace(photo.id, jpeg('whole.jpg')),
			...over,
		};
		render(PhotosField, { props: { photos, crops } });
		return crops;
	}

	it('Crop & rotate opens the whole photo at the last crop and hands the edit back', async () => {
		const crops = withCrop();
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
		await waitFor(() => expect(crops.save).toHaveBeenCalledOnce());
		expect(canvas.decodePhoto.mock.calls[0][0].name).toBe('whole.jpg');
		expect(canvas.encodePhoto.mock.calls[0][1]).toMatchObject({ width: 120, height: 80 });
		const [, file, saved] = vi.mocked(crops.save).mock.calls[0];
		expect(await file.text()).toBe('edited');
		expect(saved).toEqual(edit);
	});

	it('Use whole photo shows for the crop only and keeps the photo in view', async () => {
		withCrop();
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 2 \(b.jpg\)/ }));
		expect(screen.queryByRole('button', { name: 'Use whole photo' })).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /^Show photo 1 \(crop.jpg\)/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Use whole photo' }));
		await waitFor(() => expect(bigPhoto()).toBe('whole.jpg'));
		expect(screen.queryByRole('button', { name: 'Use whole photo' })).not.toBeInTheDocument();
	});

	it('says so when the whole photo cannot be read', async () => {
		withCrop({ source: async () => null, useWhole: async () => null });
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		await waitFor(() =>
			expect(toast).toHaveBeenCalledWith("Couldn't open the shelf photo", 'error')
		);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Use whole photo' }));
		await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
	});
});
