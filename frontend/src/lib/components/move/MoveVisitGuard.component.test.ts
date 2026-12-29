import { fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moveVisit } from '$lib/workflows/moveVisit.svelte';
import type { MoveTask } from '$lib/workflows/moveTask.svelte';

const h = vi.hoisted(() => ({
	before: (_navigation: unknown): void => {},
	goto: vi.fn(),
}));
vi.mock('$app/navigation', () => ({
	goto: h.goto,
	beforeNavigate: (callback: (navigation: unknown) => void) => (h.before = callback),
	afterNavigate: vi.fn(),
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import MoveVisitGuard from './MoveVisitGuard.svelte';

const navigation = (to: string) => ({
	from: { url: new URL('http://x/move') },
	to: { url: new URL(`http://x${to}`) },
	type: 'link',
	willUnload: false,
	cancel: vi.fn(),
});

beforeEach(() => {
	h.goto.mockReset();
	moveVisit.discard();
});

describe('leaving a Move visit', () => {
	it('asks while something is waiting or not moved, and Leave goes on', async () => {
		moveVisit.hold({ waitingCount: 1, notMovedCount: 2 } as MoveTask);
		render(MoveVisitGuard);
		const leaving = navigation('/search');
		h.before(leaving);
		flushSync();
		expect(leaving.cancel).toHaveBeenCalled();
		expect(
			screen.getByText(/1 item is still waiting for a destination\. 2 were not moved/)
		).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
		expect(h.goto).toHaveBeenCalledWith('/search');
	});

	it('does not ask again when the finish screen already said it (M24)', () => {
		moveVisit.hold({ waitingCount: 1, notMovedCount: 1, finishing: true } as MoveTask);
		render(MoveVisitGuard);
		const leaving = navigation('/search');
		h.before(leaving);
		expect(leaving.cancel).not.toHaveBeenCalled();
	});

	it.each([
		['a detour', { waitingCount: 1, notMovedCount: 1 }, '/items/1'],
		['nothing is left over', { waitingCount: 0, notMovedCount: 0 }, '/search'],
	])('does not ask for %s', (_name, counts, to) => {
		moveVisit.hold(counts as MoveTask);
		render(MoveVisitGuard);
		const leaving = navigation(to);
		h.before(leaving);
		expect(leaving.cancel).not.toHaveBeenCalled();
	});
});
