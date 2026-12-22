import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	detect: vi.fn(),
	correct: vi.fn(),
	push: vi.fn(),
}));

vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/api/vision', () => ({
	vision: { detect: mocks.detect, correct: mocks.correct },
}));
vi.mock('$app/navigation', () => ({ pushState: mocks.push, goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: {}, url: new URL('http://x/shelf/review') } }));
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
	return {
		...mod,
		get shelfSession() {
			return session.current;
		},
	};
});

import { ShelfSession } from '$lib/workflows/shelfSession.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { addTile, setTileResult } from '$lib/shelf/tiles';
import ShelfReviewStep from './ShelfReviewStep.svelte';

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

beforeEach(async () => {
	mocks.toast.mockClear();
	mocks.detect.mockReset().mockResolvedValue({ items: [], message: '', compressed_images: [] });
	mocks.push.mockClear();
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

	it('will not leave with an empty Name', async () => {
		await openCard();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: '' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Give the card a name first', 'warning')
		);
		expect(screen.getByRole('dialog')).toBeInTheDocument();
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

	it('has no Crop on a one-thing card', async () => {
		await openCard();
		expect(screen.queryByRole('button', { name: 'Crop' })).not.toBeInTheDocument();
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
