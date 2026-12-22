import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom has no canvas: decoding and encoding are faked at the editor's browser boundary.
const canvas = vi.hoisted(() => ({
	decodePhoto: vi.fn(),
	drawPreview: vi.fn(),
	encodePhoto: vi.fn(),
}));
vi.mock('./photoCanvas', () => canvas);

import CropRotateEditor from './CropRotateEditor.svelte';

const photo = (name = 'shelf.jpg', type = 'image/jpeg') => new File(['raw'], name, { type });

function setup(file = photo()) {
	const onsave = vi.fn();
	const oncancel = vi.fn();
	render(CropRotateEditor, { props: { file, onsave, oncancel } });
	return { onsave, oncancel };
}

/** The size of the saved copy the editor asked for. */
function savedSize(): { width: number; height: number } {
	const [, plan] = canvas.encodePhoto.mock.calls.at(-1)!;
	return { width: plan.width, height: plan.height };
}

beforeEach(() => {
	vi.clearAllMocks();
	canvas.decodePhoto.mockResolvedValue({ source: {}, width: 400, height: 300, close: vi.fn() });
	canvas.encodePhoto.mockImplementation(
		async (_photo, _plan, type: string) => new Blob(['edited'], { type })
	);
});

describe('CropRotateEditor', () => {
	it('saves an edited copy of the file, same name and type', async () => {
		const { onsave } = setup();
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
		const saved: File = onsave.mock.calls[0][0];
		expect(saved).toBeInstanceOf(File);
		expect(saved.name).toBe('shelf.jpg');
		expect(saved.type).toBe('image/jpeg');
		expect(savedSize()).toEqual({ width: 400, height: 300 });
		expect(canvas.encodePhoto.mock.calls[0][2]).toBe('image/jpeg');
		expect(canvas.encodePhoto.mock.calls[0][3]).toBe(0.92);
	});

	it('saves the cropped size after a side is dragged in', async () => {
		const { onsave } = setup();
		const right = await screen.findByRole('button', { name: 'Right side' });
		// One arrow press moves a side by 1% of the photo's long side (4px here).
		for (let i = 0; i < 10; i++) await fireEvent.keyDown(right, { key: 'ArrowLeft' });
		const top = screen.getByRole('button', { name: 'Top side' });
		for (let i = 0; i < 5; i++) await fireEvent.keyDown(top, { key: 'ArrowDown' });
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
		expect(savedSize()).toEqual({ width: 360, height: 280 });
	});

	it('saves a photo turned a quarter with width and height swapped', async () => {
		const { onsave } = setup();
		await fireEvent.click(await screen.findByRole('button', { name: 'Rotate right' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
		expect(savedSize()).toEqual({ width: 300, height: 400 });
	});

	it('saves a straightened photo smaller, with no empty corners', async () => {
		const { onsave } = setup();
		const slider = await screen.findByRole('slider', { name: /Straighten/ });
		await fireEvent.input(slider, { target: { value: '10' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
		const { width, height } = savedSize();
		expect(width).toBeLessThan(400);
		expect(height).toBeLessThan(300);
	});

	it('starts from the crop and turn it is given, and hands back what was saved', async () => {
		const edit = {
			rotation: { quarterTurns: 1, straighten: 0 },
			crop: { x: 10, y: 20, width: 100, height: 200 },
		};
		const onsave = vi.fn();
		render(CropRotateEditor, { props: { file: photo(), edit, onsave, oncancel: vi.fn() } });
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

		await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
		expect(savedSize()).toEqual({ width: 100, height: 200 });
		expect(onsave.mock.calls[0][1]).toEqual(edit);
	});

	it('cancels with Cancel and with Esc, saving nothing', async () => {
		const { onsave, oncancel } = setup();
		await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(oncancel).toHaveBeenCalledOnce();
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(oncancel).toHaveBeenCalledTimes(2);
		expect(onsave).not.toHaveBeenCalled();
	});

	it("refuses a photo the browser can't draw, with a message", async () => {
		canvas.decodePhoto.mockResolvedValue(null);
		const { oncancel } = setup(photo('IMG_0042.HEIC', 'image/heic'));

		expect(await screen.findByText(/can't open this photo/)).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(oncancel).toHaveBeenCalledOnce();
	});

	it('says so and stays open when the copy could not be made', async () => {
		canvas.encodePhoto.mockResolvedValue(null);
		const { onsave } = setup();
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

		expect(await screen.findByText(/Couldn't save the edited photo/)).toBeInTheDocument();
		expect(onsave).not.toHaveBeenCalled();
	});

	it('keeps its keys from the screen underneath (a viewer or sheet listening on the window)', async () => {
		const underneath = vi.fn();
		window.addEventListener('keydown', underneath);
		try {
			const { oncancel } = setup();
			const right = await screen.findByRole('button', { name: 'Right side' });

			await fireEvent.keyDown(right, { key: 'ArrowLeft' });
			await fireEvent.keyDown(document.body, { key: 'Escape' });

			expect(oncancel).toHaveBeenCalledOnce();
			expect(underneath).not.toHaveBeenCalled();
		} finally {
			window.removeEventListener('keydown', underneath);
		}
	});
});
