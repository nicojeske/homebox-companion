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
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	replaceState: h.replaceState,
	afterNavigate: vi.fn(),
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
		registerTask: (scanTask: { done: () => void }) => {
			h.done = scanTask.done;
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
		visitRows = [];
		earlierRows = [];
		queuedCount = 0;
		doneCount = 0;
		canUndoLast = false;
		doneTarget = '/';
		async start() {
			h.events.push('start');
		}
		openedFrom() {}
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

beforeEach(() => {
	h.to = null;
	h.events = [];
	h.done = null;
	h.destination = null;
	h.recent = [];
	h.waiting = 0;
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
		expect(h.events).toEqual(['start', 'finish']);
	});

	it('any other way out only leaves it', async () => {
		const { unmount } = render(MovePage);
		await vi.waitFor(() => expect(h.done).not.toBeNull());
		unmount();
		expect(h.events).toEqual(['start', 'leave']);
	});
});

describe('the start of a Move', () => {
	const bench = { id: 'bench', name: 'Workbench', path: ['Home', 'Garage'] };

	it('offers recent locations while there is no Destination; a tap sets it', async () => {
		h.recent = [bench];
		render(MovePage);
		expect(screen.getByText(/tap a recent one, or pick Lend or Gone/)).toBeInTheDocument();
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
