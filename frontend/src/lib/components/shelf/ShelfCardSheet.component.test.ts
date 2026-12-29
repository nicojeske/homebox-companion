import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	detect: vi.fn(),
	correct: vi.fn(),
	push: vi.fn(),
	holdersOf: vi.fn(),
	quickAdd: vi.fn(),
}));

vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast, dismissToast: vi.fn() }));
vi.mock('$lib/api/entities', () => ({
	entities: { get: vi.fn(), holdersOf: mocks.holdersOf },
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		uploadAttachment: vi.fn(async () => {}),
		likelyDuplicatesBatch: vi.fn(async () => ({ cards: [] })),
	},
}));
vi.mock('$lib/services/itemStateChange', () => ({ refreshAfterItemWrite: vi.fn() }));
// jsdom has no canvas: the crop editor's decode and encode are faked at its browser boundary.
vi.mock('$lib/components/photo-edit/photoCanvas', () => ({
	decodePhoto: async () => ({ source: {}, width: 400, height: 300, close: () => {} }),
	drawPreview: () => {},
	encodePhoto: async () => new Blob(['cropped'], { type: 'image/jpeg' }),
}));
vi.mock('$lib/api/vision', () => ({
	vision: { detect: mocks.detect, correct: mocks.correct },
}));
vi.mock('$app/state', () => import('./tests/pageState.svelte'));
vi.mock('$app/navigation', () => ({
	pushState: (url: string, state: App.PageState) => {
		mocks.push(url, state);
		page.state = state;
	},
	goto: vi.fn(),
	beforeNavigate: vi.fn(),
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isTouch: false, isMouse: true, isWide: false },
}));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: { tags: [], fetchTags: async () => [] },
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { flatList: [{}], tree: [], pathOf: () => 'Garage › Shelf 2' },
}));
vi.mock('$lib/workflows/shelfAnalysis.svelte', () => ({
	shelfAnalysis: { retrying: [], retry: vi.fn() },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('$lib/components/quick-add/tests/LocationPickerStub.svelte')).default,
}));

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('$lib/workflows/shelfSession.svelte', async (orig) => {
	const mod = await orig<typeof import('$lib/workflows/shelfSession.svelte')>();
	// One object for all, whenever it was imported: the session of the running test.
	const shelfSession = new Proxy({} as ShelfSession, {
		get: (_, key) => {
			const current = session.current as Record<PropertyKey, unknown> | null;
			const value = current?.[key];
			return typeof value === 'function' ? value.bind(current) : value;
		},
	});
	return { ...mod, shelfSession };
});

import { ShelfSession } from '$lib/workflows/shelfSession.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { shelfScan } from '$lib/scan/shelfScan.svelte';
import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
import { submitState } from '$lib/shelf/submit';
import { addTile, setTileResult } from '$lib/shelf/tiles';
import ShelfReviewStep from './ShelfReviewStep.svelte';
import { page } from './tests/pageState.svelte';

const photos = new Map<string, Blob>();
const store = () => ({
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
	putPhoto: async (id: string, blob: Blob) => (photos.set(id, blob), true),
	getPhoto: async (id: string) => photos.get(id) ?? null,
	deletePhotos: async (ids: readonly string[]) => ids.forEach((id) => photos.delete(id)),
});

let s: ShelfSession;
/** The browser's Back: the sheet's entry goes, and its page state with it. */
function goBack(): void {
	page.state = {};
	window.dispatchEvent(new PopStateEvent('popstate'));
}
const back = vi.spyOn(history, 'back').mockImplementation(() => {});

beforeEach(async () => {
	mocks.toast.mockClear();
	mocks.detect.mockReset().mockResolvedValue({ items: [], message: '', compressed_images: [] });
	mocks.push.mockClear();
	mocks.holdersOf.mockReset().mockResolvedValue({ holders: [] });
	back.mockClear();
	page.state = {};
	URL.createObjectURL = () => 'blob:x';
	URL.revokeObjectURL = () => {};
	photos.clear();
	photos.set('p1', new Blob(['x'], { type: 'image/jpeg' }));
	s = new ShelfSession({ store: store(), debounceMs: 0 });
	await s.start('shelf', 'review');
	session.current = s;
	s.update((r) => {
		const tile = addTile(r, 'p1');
		const form = new QuickAddForm();
		form.setLocation({ id: 'shelf', path: 'Garage › Shelf 2' }, null);
		form.type('name', 'Hinge');
		setTileResult(r, tile.id, {
			cards: [{ id: 'c1', tileId: tile.id, form: form.snapshot(), photoIds: ['p1'] }],
		});
	});
});

async function openCard() {
	render(ShelfReviewStep);
	await fireEvent.click(screen.getByRole('button', { name: 'Edit card 1' }));
	await screen.findByRole('dialog');
	await screen.findByLabelText('Name');
}

describe('the card form sheet', () => {
	it('opens Quick-add fields for the card with no save bar and no draft banner', async () => {
		await openCard();
		expect(screen.getByLabelText('Name')).toHaveValue('Hinge');
		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(screen.queryByText(/draft/i)).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
	});

	it('shows edits on the card in the list at once and keeps them in the session', async () => {
		await openCard();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Brass hinge' } });
		await waitFor(() => expect(s.record!.cards[0].form.fields.name.value).toBe('Brass hinge'));
		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(screen.getByText('Brass hinge')).toBeInTheDocument();
	});

	it('a tag typed before Next or Done stays with its card (the tap takes no focus)', async () => {
		s.update((r) => {
			const first = r.cards[0];
			r.cards.push({ ...first, id: 'c2', form: JSON.parse(JSON.stringify(first.form)) });
		});
		await openCard();
		const field = () => screen.getByLabelText('Asset tag') as HTMLInputElement;
		const tagOf = (at: number) => s.record!.cards[at].form.fields.assetTag.value;

		field().focus();
		await fireEvent.input(field(), { target: { value: '000-121' } });
		await fireEvent.touchEnd(screen.getByRole('button', { name: /Next/ }));
		await waitFor(() => expect(screen.getByText('2 of 2')).toBeInTheDocument());
		expect([tagOf(0), tagOf(1)]).toEqual(['000-121', '']);

		field().focus();
		await fireEvent.input(field(), { target: { value: '000-122' } });
		await fireEvent.touchEnd(screen.getByRole('button', { name: 'Done' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect([tagOf(0), tagOf(1)]).toEqual(['000-121', '000-122']);
	});

	it('Done works without a name; Submit all is then blocked by the card', async () => {
		await openCard();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: '' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(screen.getByText('1 needs a look before Submit all (No name)')).toBeInTheDocument();
	});

	it('has no close button; Esc is Done', async () => {
		await openCard();
		expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
		await fireEvent.keyDown(window, { key: 'Escape' });
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	it('runs the photo AI when a photo is added and stores the close-up in the session', async () => {
		await openCard();
		const input = screen
			.getByTestId('photo-column')
			.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
		await fireEvent.change(input, {
			target: { files: [new File(['z'], 'close.jpg', { type: 'image/jpeg' })] },
		});
		await waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(s.record!.cards[0].photoIds).toHaveLength(2));
		expect(s.record!.cards[0].photoIds[0]).toBe('p1');
	});

	it('Tell the AI with several items replaces the card in place by as many, same photos', async () => {
		mocks.correct.mockResolvedValue({
			items: [
				{ name: 'USB cable', quantity: 1 },
				{ name: 'HDMI cable', quantity: 1 },
			],
			message: '',
		});
		await openCard();
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		await fireEvent.input(screen.getByLabelText('Note for the AI'), {
			target: { value: 'these are two cables' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI' }));
		await waitFor(() => expect(s.record!.cards).toHaveLength(2));
		expect(s.record!.cards.map((c) => c.form.fields.name.value)).toEqual([
			'USB cable',
			'HDMI cable',
		]);
		expect(s.record!.cards.every((c) => c.photoIds.join() === 'p1')).toBe(true);
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	it('Tell the AI with one item keeps the card and fills what was not typed', async () => {
		mocks.correct.mockResolvedValue({
			items: [{ name: 'Brass hinge', quantity: 1, description: 'Folding brass hinge' }],
			message: '',
		});
		await openCard();
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		await fireEvent.input(screen.getByLabelText('Note for the AI'), {
			target: { value: "it's brass" },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI' }));
		await waitFor(() =>
			expect(screen.getByLabelText('Description')).toHaveValue('Folding brass hinge')
		);
		expect(screen.getByLabelText('Name')).toHaveValue('Hinge');
		expect(screen.getByText(/Brass hinge/)).toBeInTheDocument();
		expect(s.record!.cards).toHaveLength(1);
	});
});

describe('from card to card', () => {
	/** Cards c1 to c3 of one several-things tile, all with its photo p1. */
	beforeEach(() => {
		s.update((r) => {
			r.tiles = [];
			r.cards = [];
			const tile = addTile(r, 'p1');
			tile.kind = 'several';
			const card = (id: string, name: string) => {
				const form = new QuickAddForm();
				form.setLocation({ id: 'shelf', path: 'Garage › Shelf 2' }, null);
				form.type('name', name);
				return { id, tileId: tile.id, form: form.snapshot(), photoIds: ['p1'] };
			};
			setTileResult(r, tile.id, {
				cards: [card('c1', 'Hinge'), card('c2', 'Screw'), card('c3', 'Bolt')],
			});
		});
	});

	const names = () => s.record!.cards.map((c) => c.form.fields.name.value);
	const button = (name: string) => screen.getByRole('button', { name });
	const showsCard = (name: string) =>
		waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue(name));
	const type = (value: string) =>
		fireEvent.input(screen.getByLabelText('Name'), { target: { value } });

	it('Next and Previous go through the list, keep every edit and stop at the ends', async () => {
		await openCard();
		expect(screen.getByText('1 of 3')).toBeInTheDocument();
		expect(button('Previous')).toBeDisabled();
		await type('Hinge A');
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		await type('');
		await fireEvent.click(button('Next'));
		await showsCard('Bolt');
		expect(screen.getByText('3 of 3')).toBeInTheDocument();
		expect(button('Next')).toBeDisabled();
		await type('Bolt C');
		await fireEvent.click(button('Previous'));
		await showsCard('');
		expect(names()).toEqual(['Hinge A', '', 'Bolt C']);
		expect(submitState(s.record!).blocked.map((c) => c.id)).toEqual(['c2']);
	});

	it('one Back returns to the list however many cards were visited', async () => {
		await openCard();
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		await fireEvent.click(button('Next'));
		await showsCard('Bolt');
		expect(mocks.push).toHaveBeenCalledTimes(1);
		await type('Bolt C');
		goBack();
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(names()[2]).toBe('Bolt C');
		expect(back).not.toHaveBeenCalled();
	});

	it('a camera closed over the form leaves the form open, and Back still returns to the list', async () => {
		await openCard();
		await type('Hinge A');
		// The camera's own history entry comes and goes on top of the sheet's.
		page.state = { ...page.state, scanCamera: true };
		page.state = { cardForm: true };
		window.dispatchEvent(new PopStateEvent('popstate'));
		await new Promise((r) => setTimeout(r, 10));
		expect(screen.getByLabelText('Name')).toHaveValue('Hinge A');
		goBack();
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(back).not.toHaveBeenCalled();
	});

	it('Submit all waits with the open card and never opens one it is writing', async () => {
		const made: string[] = [];
		let finish = () => {};
		mocks.quickAdd.mockImplementation(async ({ name }: { name: string }) => {
			made.push(name);
			if (name === 'Bolt') await new Promise<void>((r) => (finish = r));
			return { item: { id: name, name, assetId: null }, movedFrom: null };
		});
		await openCard();
		const run = shelfSubmit.run();
		await waitFor(() => expect(made).toEqual(['Screw', 'Bolt']));
		expect(button('Next')).toBeDisabled();
		await type('Hinge A');
		await fireEvent.click(button('Done'));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(screen.queryByRole('button', { name: 'Edit card 3' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Leave out card 3' })).not.toBeInTheDocument();
		finish();
		await run;
		expect(made).toEqual(['Screw', 'Bolt', 'Hinge A']);
	});

	it('Done takes the one history entry off again', async () => {
		await openCard();
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		await fireEvent.click(button('Done'));
		await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('Back while Next is still storing goes to the list', async () => {
		await openCard();
		void fireEvent.click(button('Next'));
		goBack();
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	it('a scan goes to the card now open', async () => {
		const tags = () => s.record!.cards.map((c) => c.form.fields.assetTag.value);
		const scan = (assetId: string) => shelfScan.handle('review', { kind: 'asset', assetId }, '');
		await openCard();
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		await scan('000-005');
		await waitFor(() => expect(tags()).toEqual(['', '000-005', '']));
		await fireEvent.click(button('Done'));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		// Back on the list, scans go to the marked card again.
		await scan('000-006');
		await waitFor(() => expect(tags()).toEqual(['000-006', '000-005', '']));
	});

	it('a photo reading of the card just left does not reach the next one', async () => {
		let answer: (v: unknown) => void = () => {};
		mocks.detect.mockImplementation(() => new Promise((r) => (answer = r)));
		await openCard();
		const input = screen
			.getByTestId('photo-column')
			.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
		await fireEvent.change(input, {
			target: { files: [new File(['z'], 'close.jpg', { type: 'image/jpeg' })] },
		});
		await waitFor(() => expect(mocks.detect).toHaveBeenCalled());
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		answer({ items: [{ name: 'Other', description: 'late', quantity: 1 }], message: '' });
		await new Promise((r) => setTimeout(r, 10));
		expect(screen.getByLabelText('Description')).toHaveValue('');
		expect(s.record!.cards.map((c) => c.form.fields.description.value)).toEqual(['', '', '']);
		expect(s.record!.cards[0].photoIds).toHaveLength(2);
		expect(s.record!.cards[1].photoIds).toEqual(['p1']);
	});

	it('Leave out moves a nameless card to Left out, shows the next one and can be undone', async () => {
		await openCard();
		await type('');
		await fireEvent.click(button('Leave out'));
		await showsCard('Screw');
		expect(screen.getByText('1 of 2')).toBeInTheDocument();
		expect(s.record!.leftOut.map((e) => e.id)).toEqual(['c1']);
		const [message, , , options] = mocks.toast.mock.calls.at(-1)!;
		expect(message).toBe('Left out.');
		options.action.run();
		await waitFor(() => expect(screen.getByText('2 of 3')).toBeInTheDocument());
		expect(names()).toEqual(['', 'Screw', 'Bolt']);
	});

	it('Leave out on the last card returns to the list', async () => {
		render(ShelfReviewStep);
		await fireEvent.click(screen.getByRole('button', { name: 'Edit card 3' }));
		await screen.findByLabelText('Name');
		await fireEvent.click(button('Leave out'));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(names()).toEqual(['Hinge', 'Screw']);
		expect(back).toHaveBeenCalledTimes(1);
	});

	it('cards Submit all has added are passed over', async () => {
		s.update((r) => {
			r.cards[1].submit = { item: { id: 'i', name: 'Screw', assetId: null } };
		});
		await openCard();
		await fireEvent.click(button('Next'));
		await showsCard('Bolt');
		expect(screen.getByText('3 of 3')).toBeInTheDocument();
	});

	it('has one crop tool: the crop is on this card only, and Use whole photo takes it back', async () => {
		await openCard();
		expect(screen.queryByRole('button', { name: 'Crop' })).not.toBeInTheDocument();
		await fireEvent.click(button('Crop & rotate'));
		await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
		await waitFor(() => expect(s.record!.cards[0].crop?.photoId).toBeTruthy());
		const { crop, photoIds } = s.record!.cards[0];
		expect(photoIds).toEqual([crop!.photoId]);
		expect(s.record!.cards[1].photoIds).toEqual(['p1']);
		// Another card and back: the crop is still known.
		await fireEvent.click(button('Next'));
		await showsCard('Screw');
		expect(screen.queryByRole('button', { name: 'Use whole photo' })).not.toBeInTheDocument();
		await fireEvent.click(button('Previous'));
		await showsCard('Hinge');
		await fireEvent.click(await screen.findByRole('button', { name: 'Use whole photo' }));
		await waitFor(() => expect(s.record!.cards[0].photoIds).toEqual(['p1']));
		expect(s.record!.cards[0].crop).toBeUndefined();
	});
});
