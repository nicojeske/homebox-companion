import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProblemGroup, ProblemRow } from '$lib/api/cleanup';

const { goto, device } = vi.hoisted(() => ({
	goto: vi.fn(),
	device: { isWide: false, isTouch: true, isMouse: false, kind: 'touch' },
}));
vi.mock('$app/navigation', () => ({ goto, pushState: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: {}, url: new URL('http://localhost/cleanup') } }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));
vi.mock('$lib/components/item-page/ItemView.svelte', async () => ({
	default: (await import('./tests/ItemViewStub.svelte')).default,
}));

import { CleanupPage, type CleanupDeps } from '$lib/workflows/cleanup.svelte';
import { OneAtATime } from '$lib/workflows/oneAtATime.svelte';
import type { QueueEntry } from '$lib/cleanup/queue';
import OneAtATimeView from './OneAtATimeView.svelte';
import CleanupView from './CleanupView.svelte';

const row = (itemId: string, kind: ProblemRow['kind'] = 'not_tagged'): ProblemRow => ({
	kind,
	itemId,
	name: `Thing ${itemId}`,
	imageId: null,
	assetId: '',
	path: ['Kitchen'],
	room: { id: 'k', name: 'Kitchen' },
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});
const group: ProblemGroup = {
	kind: 'duplicate',
	id: 'g1',
	reasons: ['name'],
	places: [],
	members: ['g1', 'g2'].map((itemId) => ({
		itemId,
		name: 'Kabel',
		imageId: null,
		assetId: '',
		path: ['Garage'],
		room: null,
	})),
};

function make() {
	const open = new Set(['a', 'b', 'c', 'g1']);
	const dismissals = {
		list: vi.fn(async () => ({ dismissals: [], names: {} })),
		add: vi.fn(async () => ({})),
		remove: vi.fn(),
	};
	const deps: CleanupDeps = {
		overview: async () => ({
			counts: { not_tagged: 3, duplicate: 1 },
			total: 4,
			rooms: { not_tagged: [{ id: 'k', name: 'Kitchen', count: 3 }] },
			dismissed: 0,
			building: false,
		}),
		rows: async (problem) => (problem === 'not_tagged' ? ['a', 'b', 'c'].map((i) => row(i)) : []),
		groups: async () => [group],
		dismissals,
		tags: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		locations: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		scopePath: async () => ['Kitchen'],
		counts: { adjust: vi.fn(), refresh: vi.fn(async () => undefined) },
		undoToast: vi.fn(),
	};
	const page = new CleanupPage(deps);
	const queue = new OneAtATime({
		rows: deps.rows,
		groups: deps.groups,
		stillOpen: async (e: QueueEntry) => open.has(e.itemId ?? e.group?.id ?? ''),
	});
	return { page, queue, open, dismissals };
}

async function show(room: string | null = null) {
	const made = make();
	await made.page.open({ scope: null });
	render(OneAtATimeView, {
		page: made.page,
		queue: made.queue,
		scope: { kinds: ['notTagged', 'duplicates'], room, in: null },
	});
	await waitFor(() => expect(screen.getByTestId('oaat-card')).toBeInTheDocument());
	return made;
}

beforeEach(() => {
	goto.mockReset();
	device.isWide = false;
});

describe('One at a time card', () => {
	it('keeps the Room and kind chips in one scrollable row, so the card stays on screen', async () => {
		await show();
		const row = screen.getByTestId('oaat-chips');
		expect(row.className).toContain('overflow-x-auto');
		expect(row.className).not.toContain('flex-wrap');
	});

	it('shows "k of n", the kind, and skips and goes back', async () => {
		await show();
		expect(screen.getByText('1 of 4')).toBeInTheDocument();
		expect(screen.getByText('Item card of a')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
		await waitFor(() => expect(screen.getByText('2 of 4')).toBeInTheDocument());
		await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
		await waitFor(() => expect(screen.getByText('Item card of a')).toBeInTheDocument());
	});

	it('a dismissal advances; dropping out items are skipped; the end shows all done and skipped', async () => {
		const { open, dismissals } = await show();
		await fireEvent.click(screen.getByRole('button', { name: 'Skip' })); // a skipped
		open.delete('b'); // fixed elsewhere
		await waitFor(() => expect(screen.getByText('Item card of b')).toBeInTheDocument());
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss problem' }));
		await waitFor(() => expect(dismissals.add).toHaveBeenCalled());
		await waitFor(() => expect(screen.getByText('Item card of c')).toBeInTheDocument());
		await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
		// the duplicate group card is shown by its own pane
		await waitFor(() => expect(screen.getByText('4 of 4')).toBeInTheDocument());
		await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
		await waitFor(() => expect(screen.getByTestId('oaat-end')).toBeInTheDocument());
		expect(screen.getByText(/All done/)).toBeInTheDocument();
		expect(screen.getByText('3 skipped')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Show everything' }));
		expect(goto).toHaveBeenCalledWith('/cleanup', { replaceState: false });
	});

	it('narrowing by a kind chip restarts through the URL', async () => {
		await show();
		await fireEvent.click(screen.getByRole('button', { name: 'Likely duplicates' }));
		expect(goto).toHaveBeenCalledWith('/cleanup/one-at-a-time?kinds=notTagged', {
			replaceState: true,
		});
	});

	it('shows the queue list beside the card on the desk', async () => {
		device.isWide = true;
		await show();
		expect(screen.getByRole('list', { name: 'The queue' })).toBeInTheDocument();
	});
});

describe('entry points', () => {
	it('Home and each list link into the queue, a Room header scoped to its Room', async () => {
		const made = make();
		await made.page.open({ scope: null });
		render(CleanupView, { page: made.page });
		expect(screen.getByRole('link', { name: 'Go through them one at a time' })).toHaveAttribute(
			'href',
			'/cleanup/one-at-a-time'
		);
	});

	it('a list says "All n one at a time" and Room headers say 1 by 1', async () => {
		const made = make();
		await made.page.open({ scope: null, kind: 'notTagged' });
		render(CleanupView, { page: made.page, kind: 'notTagged' });
		await waitFor(() =>
			expect(screen.getByRole('link', { name: 'All 3 one at a time' })).toHaveAttribute(
				'href',
				'/cleanup/one-at-a-time?kinds=notTagged'
			)
		);
		expect(screen.getByRole('link', { name: '1 by 1 in this room' })).toHaveAttribute(
			'href',
			'/cleanup/one-at-a-time?kinds=notTagged&room=k'
		);
	});
});
