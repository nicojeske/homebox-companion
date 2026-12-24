import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom has no canvas: decoding and encoding are faked at the editor's browser boundary.
const canvas = vi.hoisted(() => ({
	decodePhoto: vi.fn(),
	drawPreview: vi.fn(),
	encodePhoto: vi.fn(),
}));
vi.mock('./photoCanvas', () => canvas);
const navigation = vi.hoisted(() => ({ leave: () => {} }));
vi.mock('$app/state', () => import('$lib/components/shelf/tests/pageState.svelte'));
vi.mock('$app/navigation', () => ({
	pushState: (_url: string, state: App.PageState) => (page.state = state),
	beforeNavigate: (run: () => void) => (navigation.leave = run),
}));

import { page } from '$lib/components/shelf/tests/pageState.svelte';
import CropRotateEditor from './CropRotateEditor.svelte';

const photo = (name = 'shelf.jpg', type = 'image/jpeg') => new File(['raw'], name, { type });

function setup(file = photo(), onkeep?: () => void) {
	const onsave = vi.fn();
	const oncancel = vi.fn();
	const { unmount } = render(CropRotateEditor, { props: { file, onsave, oncancel, onkeep } });
	return { onsave, oncancel, unmount };
}

/** The size of the saved copy the editor asked for. */
function savedSize(): { width: number; height: number } {
	const [, plan] = canvas.encodePhoto.mock.calls.at(-1)!;
	return { width: plan.width, height: plan.height };
}

beforeEach(() => {
	vi.clearAllMocks();
	page.state = {};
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

	describe('Back', () => {
		it('closes only the editor', async () => {
			page.state = { cardForm: true };
			const back = vi.spyOn(history, 'back').mockImplementation(() => {});
			const { oncancel, unmount } = setup();
			await screen.findByRole('button', { name: 'Save' });
			expect(page.state).toEqual({ cardForm: true, cropRotate: true });

			page.state = { cardForm: true };
			await waitFor(() => expect(oncancel).toHaveBeenCalledOnce());
			unmount();
			expect(back).not.toHaveBeenCalled(); // Back already took the entry off
			back.mockRestore();
		});

		it('has nothing left to go back through once the editor is closed', async () => {
			const back = vi.spyOn(history, 'back').mockImplementation(() => {});
			const { unmount } = setup();
			await screen.findByRole('button', { name: 'Save' });
			unmount();
			expect(back).toHaveBeenCalledOnce();
			back.mockRestore();
		});

		it('is left alone when another screen opens, which closes the editor', async () => {
			const back = vi.spyOn(history, 'back').mockImplementation(() => {});
			const { oncancel, unmount } = setup();
			await screen.findByRole('button', { name: 'Save' });
			navigation.leave();
			expect(oncancel).toHaveBeenCalledOnce();
			unmount();
			expect(back).not.toHaveBeenCalled();
			back.mockRestore();
		});
	});

	describe('drawing the crop', () => {
		// The 400 x 300 photo at 1:1 on the stage, its top left at (24, 24).
		beforeEach(() => {
			vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
				left: 0,
				top: 0,
				width: 448,
				height: 348,
			} as DOMRect);
			return () => vi.restoreAllMocks();
		});

		async function drag(from: [number, number], to: [number, number]): Promise<void> {
			const area = await screen.findByRole('button', { name: 'Crop area' });
			await fireEvent.pointerDown(area, { pointerId: 1, clientX: from[0], clientY: from[1] });
			await fireEvent.pointerMove(area, { pointerId: 1, clientX: to[0], clientY: to[1] });
			await fireEvent.pointerUp(area, { pointerId: 1, clientX: to[0], clientY: to[1] });
		}

		async function savedCrop(onsave: ReturnType<typeof vi.fn>) {
			await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
			await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
			return onsave.mock.calls[0][1].crop;
		}

		it('takes one drag across the whole photo; the next one moves the crop', async () => {
			const { onsave } = setup();
			await drag([74, 64], [274, 184]);
			await drag([100, 100], [110, 120]);
			const crop = await savedCrop(onsave);
			expect(crop.x).toBeCloseTo(60);
			expect(crop.y).toBeCloseTo(60);
			expect(crop.width).toBeCloseTo(200);
			expect(crop.height).toBeCloseTo(120);
		});

		it('leaves the whole photo on a tap', async () => {
			const { onsave } = setup();
			await drag([100, 100], [103, 102]);
			expect(await savedCrop(onsave)).toEqual({ x: 0, y: 0, width: 400, height: 300 });
		});

		it('can be done again after Reset', async () => {
			const { onsave } = setup();
			await drag([74, 64], [274, 184]);
			await fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
			await drag([224, 174], [124, 74]);
			expect(await savedCrop(onsave)).toEqual({ x: 100, y: 50, width: 100, height: 100 });
		});
	});

	describe('on a fresh camera shot', () => {
		it('uses an untouched shot as it is, without making a copy', async () => {
			const onkeep = vi.fn();
			const { onsave } = setup(photo(), onkeep);
			await fireEvent.click(await screen.findByRole('button', { name: 'Use photo' }));
			expect(onkeep).toHaveBeenCalledOnce();
			expect(onsave).not.toHaveBeenCalled();
			expect(canvas.encodePhoto).not.toHaveBeenCalled();
		});

		it('saves a turned shot as a copy', async () => {
			const onkeep = vi.fn();
			const { onsave } = setup(photo(), onkeep);
			await fireEvent.click(await screen.findByRole('button', { name: 'Rotate right' }));
			await fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
			await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
			expect(onkeep).not.toHaveBeenCalled();
		});

		it('discards it', async () => {
			const onkeep = vi.fn();
			const { oncancel } = setup(photo(), onkeep);
			await fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
			expect(oncancel).toHaveBeenCalledOnce();
			expect(onkeep).not.toHaveBeenCalled();
		});

		it("uses a shot the browser can't draw as it is", async () => {
			canvas.decodePhoto.mockResolvedValue(null);
			const onkeep = vi.fn();
			setup(photo('IMG_0042.HEIC', 'image/heic'), onkeep);
			await waitFor(() => expect(onkeep).toHaveBeenCalledOnce());
			expect(screen.queryByText(/can't open this photo/)).not.toBeInTheDocument();
		});
	});
});
