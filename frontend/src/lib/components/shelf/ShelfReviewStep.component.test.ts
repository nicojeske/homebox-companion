import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	retry: vi.fn(async (_id: string): Promise<string> => 'cards'),
	goToStep: vi.fn(async () => {}),
	batch: vi.fn(async (): Promise<unknown> => ({ cards: [] })),
}));

vi.mock('$lib/api/items', () => ({ items: { likelyDuplicatesBatch: mocks.batch } }));
vi.mock('$lib/shelf/navigate', () => ({ goToStep: mocks.goToStep }));

vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		flatList: [{}],
		pathOf: (id: string) => (id === 'loc' ? 'Garage › Shelf 2' : 'Attic'),
	},
}));
vi.mock('$lib/workflows/shelfAnalysis.svelte', () => ({
	shelfAnalysis: { retrying: [], retry: mocks.retry },
}));
vi.mock('$lib/utils/logger', async (orig) => ({
	...(await orig<typeof import('$lib/utils/logger')>()),
	createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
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
import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { addTile, setTileResult } from '$lib/shelf/tiles';
import ShelfReviewStep from './ShelfReviewStep.svelte';

const store = () => ({
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
	putPhoto: async () => true,
	getPhoto: async () => null,
	deletePhotos: async () => {},
});

const card = (
	tileId: string,
	name: string,
	over: Record<string, unknown> = {}
): ShelfCardRecord => ({
	id: `c-${name}`,
	tileId,
	photoIds: ['p'],
	form: {
		fields: {
			name: { value: name, source: 'ai', pills: [] },
			description: { value: '', source: null, pills: [] },
			assetTag: { value: over.number ? String(over.number) : '', source: null, pills: [] },
		},
		location: { id: (over.loc as string) ?? 'loc', path: 'x', source: null },
		tags: (over.tags as never) ?? [],
		lookup: null,
	} as never,
});

let s: ShelfSession;
beforeEach(async () => {
	mocks.toast.mockClear();
	mocks.retry.mockClear();
	URL.createObjectURL = () => 'blob:x';
	URL.revokeObjectURL = () => {};
	s = new ShelfSession({ store: store(), debounceMs: 0 });
	await s.start('loc', 'review');
	session.current = s;
});

describe('ShelfReviewStep', () => {
	it('shows "Looks like card 1" on the later card; Same thing leaves it out, Put back returns it', async () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			setTileResult(r, a.id, { cards: [card(a.id, 'Drill'), card(a.id, 'Drill 2')] });
		});
		mocks.batch.mockResolvedValue({
			cards: [
				{ id: 'c-Drill', candidates: [], matches: [] },
				{ id: 'c-Drill 2', candidates: [], matches: [{ cardId: 'c-Drill', reasons: ['name'] }] },
			],
		});
		render(ShelfReviewStep);
		expect(await screen.findByText(/Looks like card 1/)).toBeInTheDocument();
		expect(screen.getByText(/similar name/)).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Same thing' }));
		await waitFor(() => expect(s.record!.cards).toHaveLength(1));
		expect(screen.queryByText(/Looks like card 1/)).not.toBeInTheDocument();
		expect(screen.getByText('same as card 1')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Put back' }));
		await waitFor(() => expect(s.record!.cards).toHaveLength(2));
	});

	it('Two of them clears the warning', async () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			setTileResult(r, a.id, { cards: [card(a.id, 'Drill'), card(a.id, 'Drill 2')] });
		});
		mocks.batch.mockResolvedValue({
			cards: [
				{ id: 'c-Drill 2', candidates: [], matches: [{ cardId: 'c-Drill', reasons: ['name'] }] },
			],
		});
		render(ShelfReviewStep);
		await fireEvent.click(await screen.findByRole('button', { name: 'Two of them' }));
		await waitFor(() => expect(screen.queryByText(/Looks like card 1/)).not.toBeInTheDocument());
		expect(s.record!.cards).toHaveLength(2);
	});

	it('lists the cards with the heading and path line', () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			setTileResult(r, a.id, {
				cards: [
					card(a.id, 'Hinge', { number: '001-281', tags: [{ id: '1', name: 'Tools' }] }),
					card(a.id, '', { loc: 'other' }),
				],
			});
		});
		render(ShelfReviewStep);
		expect(screen.getByRole('heading', { name: '2 items' })).toBeInTheDocument();
		expect(screen.getByText('Garage › Shelf 2')).toBeInTheDocument();
		expect(screen.getByText('Hinge')).toBeInTheDocument();
		expect(screen.getByText('Tools')).toBeInTheDocument();
		expect(screen.getByText('281')).toBeInTheDocument();
		expect(screen.getByText('No name yet')).toBeInTheDocument();
		expect(screen.getByText('no tag')).toBeInTheDocument();
		expect(screen.getByText('Attic')).toBeInTheDocument();
	});

	it('a failed tile shows Retry and Remove above the rest of the list', async () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			const b = addTile(r, 'p2');
			addTile(r, 'p3');
			setTileResult(r, a.id, { cards: [card(a.id, 'Hinge')] });
			setTileResult(r, b.id, { failed: true });
		});
		render(ShelfReviewStep);
		expect(screen.getByText("Tile 2 couldn't be read")).toBeInTheDocument();
		expect(screen.getByText('Hinge')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(mocks.retry).toHaveBeenCalledWith(s.record!.tiles[1].id);
		await fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
		await waitFor(() => expect(s.record!.tiles).toHaveLength(2));
		expect(screen.queryByText("Tile 2 couldn't be read")).not.toBeInTheDocument();
	});

	it('a tile that found nothing has a Remove row and no Retry', () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			setTileResult(r, a.id, { cards: [] });
		});
		render(ShelfReviewStep);
		expect(screen.getByText('Tile 1: nothing found')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
	});

	it('says when Retry fails again', async () => {
		mocks.retry.mockResolvedValueOnce('failed');
		s.update((r) => setTileResult(r, addTile(r, 'p1').id, { failed: true }));
		render(ShelfReviewStep);
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
	});

	it('a nameless card has a name field; the bar blocks Submit all until it is named', async () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			const b = card(a.id, '');
			b.form.fields.description.value = 'brass hinge';
			setTileResult(r, a.id, { cards: [card(a.id, 'Saw'), b] });
		});
		render(ShelfReviewStep);
		expect(screen.getByText('1 needs a look before Submit all (No name)')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Submit all/ })).toBeDisabled();

		const field = screen.getByPlaceholderText('brass hinge');
		await fireEvent.input(field, { target: { value: 'Hinge' } });

		await waitFor(() => expect(s.record!.cards[1].form.fields.name.value).toBe('Hinge'));
		expect(screen.queryByText(/needs? a look/)).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Submit all 2' })).toBeEnabled();
		// The field stays up while it is typed in.
		expect(screen.getByPlaceholderText('brass hinge')).toBeInTheDocument();
	});

	it('a failed card says why, and one with photos left offers Retry', () => {
		s.update((r) => {
			const a = addTile(r, 'p1');
			const [x, y] = [card(a.id, 'Saw'), card(a.id, 'Pen')];
			x.submit = { error: 'No connection' };
			y.submit = {
				item: { id: 'i', name: 'Pen', assetId: null },
				photosLeft: ['p'],
				photoTotal: 3,
			};
			setTileResult(r, a.id, { cards: [x, y] });
		});
		render(ShelfReviewStep);
		expect(screen.getByText("Couldn't add: No connection")).toBeInTheDocument();
		expect(screen.getByText("1 of 3 photos didn't upload")).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
		expect(screen.getByText('1 failed')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Retry failed' })).toBeEnabled();
	});

	describe('left out', () => {
		const two = () =>
			s.update((r) => {
				const a = addTile(r, 'p1');
				setTileResult(r, a.id, { cards: [card(a.id, 'Hinge'), card(a.id, 'Screw')] });
			});

		it('x leaves a card out with an Undo toast and lists it as removed', async () => {
			two();
			render(ShelfReviewStep);
			await fireEvent.click(screen.getByRole('button', { name: 'Leave out card 1' }));
			await waitFor(() => expect(s.record!.cards).toHaveLength(1));
			expect(screen.getByRole('heading', { name: '1 item' })).toBeInTheDocument();
			expect(screen.getByText('Left out · 1')).toBeInTheDocument();
			expect(screen.getByText('removed')).toBeInTheDocument();
			const [, , , options] = mocks.toast.mock.calls.at(-1)!;
			expect(options.action.label).toBe('Undo');
			options.action.run();
			await waitFor(() => expect(s.record!.cards.map((c) => c.id)).toEqual(['c-Hinge', 'c-Screw']));
			expect(screen.queryByText(/Left out ·/)).not.toBeInTheDocument();
		});

		it('Put back restores the card at its list position', async () => {
			two();
			render(ShelfReviewStep);
			await fireEvent.click(screen.getByRole('button', { name: 'Leave out card 1' }));
			await screen.findByText('Left out · 1');
			await fireEvent.click(screen.getByRole('button', { name: 'Put back' }));
			await waitFor(() => expect(s.record!.leftOut).toHaveLength(0));
			expect(s.record!.cards.map((c) => c.id)).toEqual(['c-Hinge', 'c-Screw']);
		});

		it('+ More photos goes back to Capture', async () => {
			two();
			render(ShelfReviewStep);
			await fireEvent.click(screen.getByRole('button', { name: /More photos/ }));
			expect(mocks.goToStep).toHaveBeenCalledWith('capture');
		});
	});
});
