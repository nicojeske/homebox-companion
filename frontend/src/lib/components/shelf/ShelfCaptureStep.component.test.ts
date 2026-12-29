import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	dismiss: vi.fn(),
	reason: { value: null as string | null },
}));

vi.mock('$lib/api/settings', () => ({
	getConfig: async () => ({ capture_max_images: 2, capture_max_file_size_mb: 1 }),
}));
vi.mock('$lib/stores/ui.svelte', () => ({
	showToast: mocks.toast,
	dismissToast: mocks.dismiss,
}));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({
	printerSettings: {
		ensureLoaded: async () => {},
		printDisabledReason: mocks.reason.value,
		reserve: async () => [1281, 1282],
	},
}));
vi.mock('$lib/workflows/tagPrint.svelte', async (orig) => ({
	...(await orig<typeof import('$lib/workflows/tagPrint.svelte')>()),
	tagPrint: {
		print: async (pairs: Promise<unknown>) => ({ pairs: await pairs }),
		reprintLastAction: () => ({ label: 'Reprint last', run: () => {} }),
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { flatList: [{}], pathOf: () => 'Garage › Shelf 2' },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/PickerStub.svelte')).default,
}));
vi.mock('$lib/utils/logger', async (orig) => ({
	...(await orig<typeof import('$lib/utils/logger')>()),
	createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { ShelfSession } from '$lib/workflows/shelfSession.svelte';

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('$lib/workflows/shelfSession.svelte', async (orig) => {
	const mod = await orig<typeof import('$lib/workflows/shelfSession.svelte')>();
	return {
		...mod,
		get shelfSession() {
			return session.current;
		},
	};
});

import { setTileResult } from '$lib/shelf/tiles';
import { cameraShot } from '$lib/photos/cameraShot.svelte';
import { shelfCapture } from '$lib/workflows/shelfCapture.svelte';
import ShelfCaptureStep from './ShelfCaptureStep.svelte';

function store() {
	const photos = new Map<string, Blob>();
	return {
		load: async () => null,
		save: async () => true,
		clear: async () => photos.clear(),
		summary: async () => null,
		putPhoto: async (id: string, b: Blob) => (photos.set(id, b), true),
		getPhoto: async (id: string) => photos.get(id) ?? null,
		deletePhotos: async (ids: readonly string[]) => ids.forEach((i) => photos.delete(i)),
	};
}

beforeEach(async () => {
	mocks.toast.mockClear();
	URL.createObjectURL = () => 'blob:x';
	URL.revokeObjectURL = () => {};
	const s = new ShelfSession({ store: store(), debounceMs: 0 });
	await s.start('loc', 'capture');
	session.current = s;
});

const shoot = async (name: string) => {
	const input = document.querySelector('input[capture]') as HTMLInputElement;
	await fireEvent.change(input, { target: { files: [new File(['x'], name)] } });
	cameraShot.finish(cameraShot.file); // Use photo
};

describe('ShelfCaptureStep', () => {
	it('shows the path, a Take photo tile and a disabled Find items', async () => {
		render(ShelfCaptureStep);
		expect(screen.getByText('Garage › Shelf 2')).toBeInTheDocument();
		expect(screen.getByText('Take photo')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Find items' })).toBeDisabled();
		expect(await screen.findByText(/1 MB per photo/)).toBeInTheDocument();
	});

	it('a photo makes tile 1; + photo adds to it', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: 1 photo,/);
		await fireEvent.click(screen.getByRole('button', { name: 'Add photo to tile 1' }));
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 1: 2 photos,/);
	});

	it('a discarded shot makes no tile; a cropped one is all the tile keeps', async () => {
		render(ShelfCaptureStep);
		const input = document.querySelector('input[capture]') as HTMLInputElement;
		await fireEvent.change(input, { target: { files: [new File(['x'], 'bad.jpg')] } });
		cameraShot.finish(null);
		await fireEvent.change(input, { target: { files: [new File(['whole'], 'a.jpg')] } });
		expect(screen.queryByLabelText(/Tile 1: /)).toBeNull();
		const cropped = new File(['crop'], 'a.jpg');
		cameraShot.finish(cropped);
		await screen.findByLabelText(/Tile 1: 1 photo,/);
		const s = session.current as ShelfSession;
		expect(s.record!.tiles).toHaveLength(1);
		expect(await s.photoBlob(s.record!.tiles[0].photoIds[0])).toBe(cropped);
	});

	it('a new tile is One thing; the switch changes how it is read', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		const one = screen.getByRole('button', { name: 'One thing' });
		const several = screen.getByRole('button', { name: 'Several things' });
		expect(one).toHaveAttribute('aria-pressed', 'true');
		await fireEvent.click(several);
		expect(s.record!.tiles[0].kind).toBe('several');
		expect(several).toHaveAttribute('aria-pressed', 'true');
		expect(screen.queryByRole('button', { name: 'Add photo to tile 1' })).toBeNull();
		await fireEvent.click(one);
		await screen.findByRole('button', { name: 'Add photo to tile 1' });
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('switching a scanned tile removes tag and barcode, and Undo restores all three', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		s.update((r) => {
			r.tiles[0].number = '001-281';
			r.tiles[0].barcode = '4006381333931';
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Several things' }));
		expect(s.record!.tiles[0]).toMatchObject({ number: null, barcode: null });
		const [message, , , options] = mocks.toast.mock.lastCall!;
		expect(message).toContain('tag 001-281 and product barcode 4006381333931');
		expect(options.action.label).toBe('Undo');
		options.action.run();
		expect(s.record!.tiles[0]).toMatchObject({
			kind: 'one',
			number: '001-281',
			barcode: '4006381333931',
		});
	});

	it('shows the product barcode, which can be removed and put back', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		s.update((r) => void (r.tiles[0].barcode = '4006381333931'));
		await screen.findByText('4006381333931');
		await fireEvent.click(
			screen.getByRole('button', { name: 'Remove product barcode from tile 1' })
		);
		expect(screen.queryByText('4006381333931')).toBeNull();
		mocks.toast.mock.lastCall![3].action.run();
		await screen.findByText('4006381333931');
	});

	it('Remove takes an unread tile off at once', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		await fireEvent.click(screen.getByRole('button', { name: 'Remove tile 1' }));
		await waitFor(() => expect(screen.queryByLabelText(/Tile 1: /)).toBeNull());
	});

	it('says so at the photo limit', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 2: /);
		await shoot('c.jpg');
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Maximum 2 images allowed', 'warning')
		);
	});

	it('Print tag numbers the tile, shows the number and goes away', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 2: /);
		// Only the marked tile carries its actions.
		await fireEvent.click(screen.getByRole('button', { name: 'Print tag' }));
		// The number is drawn as on a card: 001 over an underlined 281.
		const tail = await screen.findByText('281');
		expect(tail.className).toContain('underline');
		expect(screen.getByText('001')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Print tag' })).toBeNull();
		expect(mocks.toast).toHaveBeenCalledWith(
			'Printed 001-281 for tile 2 ·\u00a0spare\u00a0001-282',
			'success',
			expect.anything(),
			expect.anything()
		);
	});

	it('Print tag is absent on several-things tiles', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		await fireEvent.click(screen.getByRole('button', { name: 'Several things' }));
		await waitFor(() => expect(screen.queryByRole('button', { name: 'Print tag' })).toBeNull());
	});
});

describe('ShelfCaptureStep Find items', () => {
	it('counts the tiles not yet read and calls onfind', async () => {
		const onfind = vi.fn();
		render(ShelfCaptureStep, { onfind });
		await shoot('a.jpg');
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 2: /);
		await fireEvent.click(screen.getByRole('button', { name: /Find items in 2 tiles/ }));
		expect(onfind).toHaveBeenCalled();
	});

	it('shows progress and Cancel while it runs', async () => {
		const oncancel = vi.fn();
		render(ShelfCaptureStep, { onfind: () => {}, finding: { done: 1, total: 3 }, oncancel });
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		expect(screen.getByText('1 of 3 tiles read')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(oncancel).toHaveBeenCalled();
	});

	it('with only cards left to see, the button leads back to them', async () => {
		const onback = vi.fn();
		render(ShelfCaptureStep, { onfind: () => {}, onback });
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		const tile = s.record!.tiles[0];
		s.update((r) => {
			setTileResult(r, tile.id, {
				cards: [{ id: 'c1', tileId: tile.id, photoIds: tile.photoIds } as never],
			});
		});
		await fireEvent.click(await screen.findByRole('button', { name: 'Back to 1 item' }));
		expect(onback).toHaveBeenCalled();
	});

	it('a read tile shows a check and its kind, and asks before it is removed', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		const tile = s.record!.tiles[0];
		s.update((r) => {
			setTileResult(r, tile.id, {
				cards: [{ id: 'c1', tileId: tile.id, photoIds: tile.photoIds } as never],
			});
		});
		await screen.findByRole('img', { name: 'Read' });
		expect(screen.getByText('One thing')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'One thing' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Add photo to tile 1' })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove tile 1' }));
		expect(await screen.findByText(/its 1 card goes with it/)).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

		await fireEvent.click(screen.getByLabelText(/Tile 1: 1 photo,/));
		await fireEvent.click(await screen.findByRole('button', { name: 'Remove photo 1' }));
		expect(await screen.findByText(/its 1 card goes with it/)).toBeInTheDocument();
		expect(s.record!.tiles).toHaveLength(1);
		await fireEvent.click(screen.getByRole('button', { name: 'Remove tile' }));
		await waitFor(() => expect(s.record!.tiles).toHaveLength(0));
		expect(s.record!.cards).toHaveLength(0);
	});
});

describe('ShelfCaptureStep compact tiles and Undo', () => {
	it('only the marked tile carries actions; another is marked with one tap', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 2: /);
		expect(screen.getAllByRole('group')).toHaveLength(1);
		expect(screen.queryByRole('button', { name: 'Add photo to tile 1' })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Send scans to tile 1' }));
		await screen.findByRole('button', { name: 'Add photo to tile 1' });
		expect(screen.queryByRole('button', { name: 'Add photo to tile 2' })).toBeNull();
	});

	it('Remove on an unread tile has an Undo that brings back tile and photo', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		const [photo] = s.record!.tiles[0].photoIds;
		await fireEvent.click(screen.getByRole('button', { name: 'Remove tile 1' }));
		await waitFor(() => expect(s.record!.tiles).toHaveLength(0));
		mocks.toast.mock.lastCall![3].action.run();
		await screen.findByLabelText(/Tile 1: /);
		expect(await s.photoBlob(photo)).not.toBeNull();
	});

	it('removing one of two photos has an Undo that puts it back in its place', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		await fireEvent.click(screen.getByRole('button', { name: 'Add photo to tile 1' }));
		await shoot('b.jpg');
		await fireEvent.click(await screen.findByLabelText(/Tile 1: 2 photos,/));
		const s = session.current as ShelfSession;
		const before = [...s.record!.tiles[0].photoIds];
		await fireEvent.click(await screen.findByRole('button', { name: 'Remove photo 1' }));
		expect(s.record!.tiles[0].photoIds).toEqual([before[1]]);
		mocks.toast.mock.lastCall![3].action.run();
		expect(s.record!.tiles[0].photoIds).toEqual(before);
	});

	it('a tag can be taken off the marked tile, with Undo', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		const s = session.current as ShelfSession;
		s.update((r) => void (r.tiles[0].number = '001-281'));
		await fireEvent.click(
			await screen.findByRole('button', { name: 'Remove tag 001-281 from tile 1' })
		);
		expect(s.record!.tiles[0].number).toBeNull();
		mocks.toast.mock.lastCall![3].action.run();
		expect(s.record!.tiles[0].number).toBe('001-281');
	});

	it('with cards and unread tiles, Review stands beside Find items', async () => {
		const onback = vi.fn();
		render(ShelfCaptureStep, { onfind: () => {}, onback });
		await shoot('a.jpg');
		await shoot('b.jpg');
		await screen.findByLabelText(/Tile 2: /);
		const s = session.current as ShelfSession;
		const tile = s.record!.tiles[0];
		s.update((r) =>
			setTileResult(r, tile.id, {
				cards: [{ id: 'c1', tileId: tile.id, photoIds: tile.photoIds } as never],
			})
		);
		await fireEvent.click(await screen.findByRole('button', { name: 'Review 1 item' }));
		expect(onback).toHaveBeenCalled();
		expect(screen.getByRole('button', { name: /Find items in 1 tile/ })).toBeEnabled();
	});

	it('a scan toast replaces the one before it', async () => {
		render(ShelfCaptureStep);
		await shoot('a.jpg');
		await screen.findByLabelText(/Tile 1: /);
		mocks.toast.mockReturnValueOnce(41);
		await shelfCapture.scan.onCode({ kind: 'barcode', gtin: '4006381333931' } as never);
		await shelfCapture.scan.onCode({ kind: 'barcode', gtin: '5449000000996' } as never);
		expect(mocks.dismiss).toHaveBeenCalledWith(41);
	});
});
