import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	to: null as string | null,
	setLocation: vi.fn(),
	events: [] as string[],
	replaceState: vi.fn(),
	done: null as null | (() => void),
	destination: null as object | null,
	recent: [] as { id: string; name: string; path: string[] }[],
	waiting: 0,
	choices: null as object[] | null,
	handles: [] as readonly string[],
	filed: vi.fn(),
	resumed: null as { name: string; minutesAgo: number } | null,
	notFiled: { count: 0, offline: false },
	rows: [] as object[],
	navigated: (_navigation: unknown): void => {},
	openedFrom: vi.fn(),
}));

vi.mock('$lib/api/search', () => ({
	search: {
		query: async () => ({
			hits: [
				{
					id: 'old',
					name: 'Old lamp',
					assetId: null,
					path: [],
					state: { status: 'gone', loan: null },
				},
				{
					id: 'saw',
					name: 'Saw',
					assetId: '000-004',
					path: [],
					thumbnailId: 'ph',
					state: { status: 'home', loan: null },
				},
				{
					id: 'tape',
					name: 'Tape',
					assetId: null,
					path: [],
					thumbnailId: null,
					state: { status: 'home', loan: null },
				},
			].map((hit) => ({ quantity: 1, ...hit })),
		}),
	},
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	replaceState: h.replaceState,
	afterNavigate: (callback: (navigation: unknown) => void) => (h.navigated = callback),
	beforeNavigate: vi.fn(),
}));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://localhost/move${h.to ? `?to=${h.to}` : ''}`);
		},
	},
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ routeGuards: { move: () => true } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: {
		registerTask: (scanTask: { done: () => void; handles: string[] }) => {
			h.done = scanTask.done;
			h.handles = scanTask.handles;
			return () => {};
		},
	},
}));
vi.mock('$lib/workflows/moveTask.svelte', () => ({
	MoveTask: class {
		destination = h.destination;
		recentLocations = h.recent;
		destinationPath = [];
		destinationText = null;
		location = null;
		waitingCount = h.waiting;
		waitingRows = [];
		notFiled = h.notFiled;
		resumed = h.resumed;
		undoQuestion = null;
		heldCount = 0;
		pick(item: unknown) {
			h.filed(item);
		}
		async keepDestination() {
			h.events.push('keep');
		}
		async clearDestination() {
			h.events.push('clear');
		}
		async retryAll() {
			h.events.push('retryAll');
		}
		visitRows = h.rows;
		earlierRows = [];
		earlierVisits = [];
		lastRow = h.rows[0] ?? null;
		scanned = { count: 0, row: null };
		finishing = false;
		finishGroups = [];
		finishLine = null;
		busy = false;
		showFinish() {
			h.events.push('showFinish');
		}
		backToList() {}
		queuedCount = 0;
		doneCount = 0;
		canUndoLast = false;
		doneTarget = '/';
		choices = h.choices;
		fileItem(item: unknown) {
			h.filed(item);
		}
		closeChoices() {
			h.events.push('closeChoices');
		}
		async start() {
			h.events.push('start');
		}
		async checkDestination() {
			h.events.push('check');
		}
		openedFrom(from: string) {
			h.openedFrom(from);
		}
		async finish() {
			h.events.push('finish');
		}
		async leave() {
			h.events.push('leave');
		}
		async setLocation(id: string) {
			h.events.push(`set:${id}`);
			h.setLocation(id);
			return true;
		}
	},
}));

import MovePage from './+page.svelte';
import { moveVisit } from '$lib/workflows/moveVisit.svelte';

const leaveFor = (to: string) => moveVisit.navigated({ from: '/move', to, type: 'goto' });

beforeEach(() => {
	moveVisit.discard();
	h.resumed = null;
	h.notFiled = { count: 0, offline: false };
	h.to = null;
	h.events = [];
	h.done = null;
	h.destination = null;
	h.recent = [];
	h.waiting = 0;
	h.choices = null;
	h.rows = [];
	h.filed.mockReset();
	h.setLocation.mockReset();
	h.replaceState.mockReset();
});

describe('Move page', () => {
	it('?to= sets that location as the Destination once the task has started', async () => {
		h.to = 'shelf';
		render(MovePage);
		await vi.waitFor(() => expect(h.setLocation).toHaveBeenCalledWith('shelf'));
		expect(h.events).toEqual(['start', 'set:shelf']);
	});

	it('drops ?to= from the URL once applied, so a reload does not re-apply it', async () => {
		h.to = 'shelf';
		render(MovePage);
		await vi.waitFor(() => expect(h.setLocation).toHaveBeenCalledWith('shelf'));
		expect(h.replaceState).toHaveBeenCalledWith('/move', {});
	});

	it('without ?to= the Destination stays as the task restored it', async () => {
		render(MovePage);
		await vi.waitFor(() => expect(h.events).toEqual(['start']));
		expect(h.setLocation).not.toHaveBeenCalled();
		expect(h.replaceState).not.toHaveBeenCalled();
	});
});

describe('leaving the Move page', () => {
	it('Done finishes the task', async () => {
		const { unmount } = render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		h.done!();
		unmount();
		await leaveFor('/');
		expect(h.events).toEqual(['start', 'finish']);
	});

	it('Done with something to show opens the finish screen instead of leaving', async () => {
		h.rows = [{ key: 'r1', itemId: 'i1', name: 'Drill', status: 'done', destination: 'Garage' }];
		render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		h.done!();
		expect(h.events).toContain('showFinish');
		expect(h.events).not.toContain('finish');
	});

	it('any other way out only leaves it', async () => {
		const { unmount } = render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		unmount();
		await leaveFor('/search');
		expect(h.events).toEqual(['start', 'leave']);
	});
});

describe('a detour', () => {
	it('keeps the visit: coming back does not start a new one', async () => {
		const first = render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		first.unmount();
		await leaveFor('/items/1');
		h.done = null;
		render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		// Not started again, but the Destination is looked at: the item page may have deleted it.
		expect(h.events).toEqual(['start', 'check']);
	});
});

describe('what the page offers', () => {
	it('Keep and Clear on a restored Destination', async () => {
		h.resumed = { name: 'Attic', minutesAgo: 40 };
		render(MovePage);
		expect(screen.getByText('Still moving to Attic (set 40 min ago)')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
		expect(h.events).toEqual(expect.arrayContaining(['keep', 'clear']));
	});

	it('the offline summary with Retry all failed', async () => {
		h.notFiled = { count: 4, offline: true };
		render(MovePage);
		expect(screen.getByText('No connection · 4 scans not filed')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Retry all failed' }));
		expect(h.events).toContain('retryAll');
	});
});

describe('the start of a Move', () => {
	const bench = { id: 'bench', name: 'Workbench', path: ['Home', 'Garage'] };

	it('offers recent locations while there is no Destination; a tap sets it', async () => {
		h.recent = [bench];
		render(MovePage);
		// The divider says how to start; nothing says it a second time.
		expect(screen.queryByText(/pick Lend or Gone/)).not.toBeInTheDocument();
		expect(screen.getByText('Recent')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Workbench/ }));
		expect(h.setLocation).toHaveBeenCalledWith('bench');
	});

	it('offers none once there is a Destination', () => {
		h.recent = [bench];
		h.destination = { kind: 'location' };
		render(MovePage);
		expect(screen.queryByRole('button', { name: /Workbench/ })).not.toBeInTheDocument();
	});
});

describe('moving without a tag', () => {
	it('takes product barcodes too', async () => {
		render(MovePage);
		await vi.waitFor(() => expect(h.handles).toContain('barcode'));
	});

	it('Add by name keeps the picker open, marks what was added and leaves gone items out', async () => {
		render(MovePage);
		await fireEvent.click(screen.getByRole('button', { name: 'Add by name' }));
		const tape = await screen.findByRole('button', { name: /Tape/ });
		expect(screen.queryByRole('button', { name: /Old lamp/ })).not.toBeInTheDocument();
		// untagged first
		const names = screen.getAllByRole('button', { name: /Saw|Tape/ }).map((b) => b.textContent);
		expect(names[0]).toContain('Tape');

		await fireEvent.click(tape);
		expect(h.filed).toHaveBeenCalledWith({ itemId: 'tape', name: 'Tape', photoId: null });
		expect(await screen.findByRole('button', { name: /Tape.*added/s })).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: /Saw/ }));
		expect(h.filed).toHaveBeenLastCalledWith({ itemId: 'saw', name: 'Saw', photoId: 'ph' });
	});

	it('a pick from the items with a barcode files it and closes the list', async () => {
		h.choices = [
			{ id: 'a', name: 'Glue A', assetId: null, thumbnailId: 'p', archived: false, path: [] },
			{ id: 'b', name: 'Glue B', assetId: null, thumbnailId: null, archived: false, path: [] },
		];
		render(MovePage);
		await fireEvent.click(screen.getByRole('button', { name: /Glue A/ }));
		expect(h.filed).toHaveBeenCalledWith({ itemId: 'a', name: 'Glue A', photoId: 'p' });
		expect(h.events).toContain('closeChoices');
	});
});

describe('where Move was opened from', () => {
	it('is the page before', () => {
		render(MovePage);
		h.navigated({ from: { url: new URL('http://localhost/search?q=drill') } });
		expect(h.openedFrom).toHaveBeenCalledWith('/search?q=drill');
	});

	it.each([
		['no page before', null],
		['a page before without its address, as after a reload', { url: null }],
	])('nothing with %s: the page goes on working', (_name, from) => {
		h.openedFrom.mockClear();
		render(MovePage);
		expect(() => h.navigated({ from })).not.toThrow();
		expect(h.openedFrom).not.toHaveBeenCalled();
	});
});
