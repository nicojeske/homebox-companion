/**
 * The Saved card (#199): photo, Add another first, and the fixes for "No photo" and "Not tagged".
 * Runs the real workflow and print pipeline errors; the API and the printer are stand-ins.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	quickAdd: vi.fn(),
	problems: vi.fn(),
	upload: vi.fn(),
	putAssetId: vi.fn(),
	restoreAssetId: vi.fn(),
	print: vi.fn(),
	refresh: vi.fn(),
	touch: true,
	reason: null as string | null,
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		likelyDuplicates: vi.fn().mockResolvedValue({ candidates: [] }),
		uploadAttachment: mocks.upload,
		putAssetId: mocks.putAssetId,
		restoreAssetId: mocks.restoreAssetId,
	},
}));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: vi.fn(), lookup: vi.fn() } }));
vi.mock('$lib/api/entities', () => ({ entities: { get: vi.fn(), holdersOf: vi.fn() } }));
vi.mock('$lib/services/itemStateChange', () => ({ refreshAfterItemWrite: mocks.refresh }));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({
	printerSettings: {
		ensureLoaded: async () => {},
		load: async () => {},
		reserve: async () => [1281, 1282],
		printingAvailable: true,
		state: { next_tag_number: 1281 },
		get printDisabledReason() {
			return mocks.reason;
		},
	},
}));
vi.mock('$lib/workflows/tagPrint.svelte', async (orig) => ({
	...(await orig<typeof import('$lib/workflows/tagPrint.svelte')>()),
	tagPrint: {
		print: mocks.print,
		reprintLastAction: () => ({ label: 'Reprint last', run: () => {} }),
		lastPrint: null,
	},
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
		get isMouse() {
			return !mocks.touch;
		},
		isWide: false,
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { pathOf: () => 'Garage', flatList: [], tree: [] },
}));

import type { DraftStore } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from '$lib/workflows/quickAdd.svelte';
import { TagPrintError, type TagPair } from '$lib/workflows/tagPrint.svelte';
import QuickAddView from './QuickAddView.svelte';

const store: DraftStore = {
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
};
const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const later = <T>() => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
};
const messages = () => mocks.toast.mock.calls.map(([message]) => message as string);
const hints = () => screen.queryByRole('list', { name: 'Hints' });
const addButton = () => screen.queryByRole('button', { name: /No photo/ });
const printButton = () => screen.queryByRole('button', { name: /Not tagged/ });

let add: QuickAdd;
let urls: string[];
let revoked: string[];
/** What the problems check finds; the writes below change it. */
let found: string[];

beforeEach(() => {
	Object.values(mocks).forEach((m) => typeof m === 'function' && m.mockReset());
	mocks.touch = false;
	mocks.reason = null;
	urls = [];
	revoked = [];
	vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => {
		urls.push(`blob:${(file as File).name}:${urls.length}`);
		return urls.at(-1)!;
	});
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url));
	found = ['no_photo', 'not_tagged', 'vague_name'];
	mocks.quickAdd.mockResolvedValue({ item: { id: 'i1', name: 'Pen', assetId: null } });
	mocks.problems.mockImplementation(async () => ({ problems: [...found] }));
	mocks.upload.mockImplementation(async () => {
		found = found.filter((p) => p !== 'no_photo');
	});
	mocks.putAssetId.mockImplementation(async (_id: string, assetId: string) => {
		found = found.filter((p) => p !== 'not_tagged');
		return { assetId, previousAssetId: 0, previousSharedWith: [] };
	});
	mocks.print.mockImplementation(async (pairs: Promise<TagPair[]>) => ({ pairs: await pairs }));
	add = new QuickAdd(store);
	add.form.type('name', 'Pen');
	add.form.setLocation({ id: 'a', path: 'Garage' }, null);
});
afterEach(() => vi.restoreAllMocks());

async function saved(files: File[] = []) {
	add.photos.add(files);
	await add.save();
	return render(QuickAddView, { add });
}
function choose(container: HTMLElement, ...files: File[]) {
	const input = container.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
	return fireEvent.change(input, { target: { files } });
}

describe('the Saved card', () => {
	it('leads with Add another', async () => {
		await saved();
		const buttons = screen.getAllByRole('button', { name: /Add another|Open item/ });
		expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Add another', 'Open item']);
	});

	it('shows the primary photo from the file just taken and releases its URL', async () => {
		found = [];
		const { unmount } = await saved([photo('a.jpg'), photo('b.jpg')]);
		const image = await screen.findByRole('img', { name: 'Pen' });
		const url = image.getAttribute('src')!;
		expect(url).toContain('a.jpg');
		unmount();
		expect(revoked).toContain(url);
	});

	it('shows the next photo when the primary one failed, and the primary after Retry', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		await saved([photo('a.jpg'), photo('b.jpg')]);
		expect(screen.getByRole('img', { name: 'Pen' }).getAttribute('src')).toContain('b.jpg');
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() =>
			expect(screen.getByRole('img', { name: 'Pen' }).getAttribute('src')).toContain('a.jpg')
		);
	});

	it('draws the other hints as plain text', async () => {
		await saved();
		const item = within(hints()!).getByText('Vague name');
		expect(item.querySelector('button, a, [tabindex]')).toBeNull();
		expect(item.getAttribute('tabindex')).toBeNull();
		expect(item.className).not.toMatch(/border/);
	});
});

describe('No photo on the Saved card', () => {
	it('uploads to the item as primary, shows it and drops the hint', async () => {
		const { container } = await saved();
		expect(screen.queryByRole('img', { name: 'Pen' })).toBeNull();
		await choose(container, photo('c.jpg'));
		expect(await screen.findByRole('img', { name: 'Pen' })).toBeInTheDocument();
		expect(mocks.upload).toHaveBeenCalledWith('i1', expect.any(File), { primary: true });
		await waitFor(() => expect(addButton()).toBeNull());
		expect(mocks.refresh).toHaveBeenCalled();
		expect(add.photos.items).toEqual([]);
		expect(screen.queryByText(/didn't upload/)).toBeNull();
	});

	it('offers Camera and Gallery on touch', async () => {
		mocks.touch = true;
		await saved();
		expect(screen.getByRole('group', { name: /No photo/ })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Camera' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Gallery' })).toBeInTheDocument();
	});

	it('shows the reason of a failed upload and keeps the button', async () => {
		const { container } = await saved();
		mocks.upload.mockRejectedValue(new Error('boom'));
		await choose(container, photo('c.jpg'));
		expect(await screen.findByRole('alert')).toHaveTextContent('Could not add the photo');
		expect(addButton()).toBeEnabled();
	});

	it('reaches the saved item after the next one started, and leaves the new form alone', async () => {
		const { container } = await saved();
		const upload = later<void>();
		mocks.upload.mockReturnValue(upload.promise);
		await choose(container, photo('c.jpg'), photo('d.jpg'));
		add.addAnother();
		upload.resolve();
		await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(2));
		expect(mocks.upload.mock.calls.map(([id]) => id)).toEqual(['i1', 'i1']);
		expect(add.photos.items).toEqual([]);
		expect(add.saved).toBeNull();
	});
});

describe('Not tagged on the Saved card', () => {
	it('prints, writes the number to the item and drops the hint', async () => {
		await saved();
		await fireEvent.click(printButton()!);
		expect(await screen.findByText('001-281')).toBeInTheDocument();
		expect(mocks.putAssetId).toHaveBeenCalledWith('i1', '001-281');
		expect(mocks.refresh).toHaveBeenCalled();
		await waitFor(() => expect(printButton()).toBeNull());
		expect(messages()).toContain('Printed 001-281 for this item ·\u00a0spare\u00a0001-282');
	});

	it('hands the printer the reservation inside the click', async () => {
		await saved();
		printButton()!.click();
		expect(mocks.print).toHaveBeenCalledTimes(1);
	});

	it('keeps the button when the print failed, and its retry writes the number', async () => {
		await saved();
		mocks.print.mockRejectedValue(new TagPrintError('Out of paper', 'prepare', [[1281, 1282]], 0));
		await fireEvent.click(printButton()!);
		await waitFor(() => expect(printButton()).toBeEnabled());
		expect(mocks.putAssetId).not.toHaveBeenCalled();
		mocks.print.mock.calls[0][1].retry([[1281, 1282]]);
		expect(await screen.findByText('001-281')).toBeInTheDocument();
	});

	it('says why when the number could not be written', async () => {
		await saved();
		mocks.putAssetId.mockRejectedValue(new Error('Asset ID 001-281 is already on item Saw'));
		await fireEvent.click(printButton()!);
		await waitFor(() =>
			expect(messages()).toContain(
				'Printed 001-281, but it was not saved to this item: Asset ID 001-281 is already on item Saw'
			)
		);
		expect(printButton()).toBeEnabled();
	});

	it('a retry after a spare tag went on leaves that number alone', async () => {
		await saved();
		mocks.print.mockRejectedValue(new TagPrintError('Out of paper', 'prepare', [[1281, 1282]], 0));
		await fireEvent.click(printButton()!);
		await add.savedCard.putTag('001-044');
		mocks.print.mock.calls[0][1].retry([[1281, 1282]]);
		await waitFor(() => expect(messages().at(-1)).toContain('both spare'));
		expect(mocks.putAssetId).toHaveBeenCalledTimes(1);
		expect(add.saved?.assetId).toBe('001-044');
	});

	it('reaches the saved item after the next one started, and leaves the new form alone', async () => {
		await saved();
		const run = later<{ pairs: TagPair[] }>();
		mocks.print.mockReturnValue(run.promise);
		await fireEvent.click(printButton()!);
		add.addAnother();
		run.resolve({ pairs: [[1281, 1282]] });
		await waitFor(() => expect(mocks.putAssetId).toHaveBeenCalledWith('i1', '001-281'));
		await waitFor(() =>
			expect(messages()).toContain('Printed 001-281 for Pen ·\u00a0spare\u00a0001-282')
		);
		expect(add.saved).toBeNull();
		expect(add.form.field('assetTag').value).toBe('');
	});

	it('says why when printing is not possible, and that a spare tag can be scanned', async () => {
		mocks.reason = 'Printing needs Chrome';
		mocks.touch = true;
		await saved();
		expect(printButton()).toBeDisabled();
		expect(screen.getByText('Printing needs Chrome')).toBeInTheDocument();
		expect(screen.getByText('You can scan a spare tag instead.')).toBeInTheDocument();
	});
});

describe('the Saved card and #213', () => {
	it('offers Print tag for an item without a tag even when no hint came (A12)', async () => {
		mocks.problems.mockRejectedValue(new Error('offline'));
		await saved();
		expect(printButton()).toBeInTheDocument();
	});

	it('does not ask for a photo while one is still to upload (A13)', async () => {
		mocks.upload.mockRejectedValue(new Error('boom'));
		await saved([photo('a.jpg')]);
		expect(screen.getByText("1 of 1 photo didn't upload")).toBeInTheDocument();
		expect(addButton()).toBeNull();
	});
});
