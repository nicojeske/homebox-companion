import { render } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	to: null as string | null,
	setLocation: vi.fn(),
	events: [] as string[],
	replaceState: vi.fn(),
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
	scanRouter: { registerTask: () => () => {} },
}));
vi.mock('$lib/workflows/moveTask.svelte', () => ({
	MoveTask: class {
		destination = null;
		destinationPath = [];
		destinationText = null;
		location = null;
		waitingCount = 0;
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
