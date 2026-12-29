import { describe, expect, it, vi } from 'vitest';
import type { MoveTask } from './moveTask.svelte';

const h = vi.hoisted(() => ({ clear: vi.fn() }));
vi.mock('$lib/services/undoStore.svelte', () => ({ undoStore: { clear: h.clear } }));
import { forgetMoves, MoveVisit, moveVisit } from './moveVisit.svelte';

function held() {
	const visit = new MoveVisit();
	const task = { finish: vi.fn(), leave: vi.fn() };
	visit.hold(task as unknown as MoveTask);
	return { visit, task };
}
const go = (from: string, to: string, type = 'link') => ({ from, to, type });

describe('the Move visit across a detour (G5)', () => {
	it.each(['/items/1', '/locations/l1', '/barcode/400', '/tag/000-312'])(
		'survives %s and back',
		async (path) => {
			const { visit, task } = held();
			await visit.navigated(go('/move', path, 'goto'));
			await visit.navigated(go(path, '/move', 'popstate'));
			expect(visit.task).toBe(task);
			expect(task.leave).not.toHaveBeenCalled();
		}
	);

	it.each([
		go('/move', '/'),
		go('/items/1', '/search'),
		go('/move', '/locations'),
		go('/move', '/locations/l1', 'popstate'),
	])('ends on leaving for elsewhere: %o', async (navigation) => {
		const { visit, task } = held();
		await visit.navigated(navigation);
		expect(visit.task).toBeNull();
		expect(task.leave).toHaveBeenCalled();
		expect(task.finish).not.toHaveBeenCalled();
	});

	it('Done finishes it, even towards a location page', async () => {
		const { visit, task } = held();
		visit.done();
		await visit.navigated(go('/move', '/locations/l1', 'goto'));
		expect(task.finish).toHaveBeenCalled();
		expect(visit.task).toBeNull();
	});

	it('Stay calls a Done off', async () => {
		const { visit, task } = held();
		visit.done();
		visit.stay();
		await visit.navigated(go('/move', '/items/1'));
		expect(task.finish).not.toHaveBeenCalled();
		expect(visit.task).toBe(task);
	});
});

describe('leaving the finish screen', () => {
	it('by any way is Done', async () => {
		const visit = new MoveVisit();
		const task = { finishing: true, finish: vi.fn(), leave: vi.fn() };
		visit.hold(task as unknown as MoveTask);
		await visit.navigated(go('/move', '/search'));
		expect(task.finish).toHaveBeenCalled();
		expect(task.leave).not.toHaveBeenCalled();
	});
});

describe('a collection switch or a logout', () => {
	it('empties the held task and the store', async () => {
		const task = { reset: vi.fn() };
		moveVisit.hold(task as unknown as MoveTask);
		await forgetMoves();
		expect(task.reset).toHaveBeenCalled();
		expect(h.clear).toHaveBeenCalled();
		moveVisit.discard();
	});
});

describe('Open on a refused code that leads to Search (#213 review)', () => {
	async function opened() {
		const made = held();
		made.visit.openingSearch();
		await made.visit.navigated(go('/move', '/search', 'goto'));
		return made;
	}

	it('keeps the visit, through a result and back, until Move', async () => {
		const { visit, task } = await opened();
		expect(visit.task).toBe(task);
		expect(visit.searching).toBe(true);
		await visit.navigated(go('/search', '/items/1'));
		await visit.navigated(go('/items/1', '/search', 'popstate'));
		expect(visit.task).toBe(task);
		await visit.navigated(go('/search', '/move', 'popstate'));
		expect(visit.searching).toBe(false);
		expect(task.leave).not.toHaveBeenCalled();
	});

	it.each([go('/search', '/'), go('/items/1', '/search')])(
		'still ends on the way elsewhere: %o',
		async (navigation) => {
			const { visit, task } = await opened();
			await visit.navigated(navigation);
			expect(visit.task).toBeNull();
			expect(task.leave).toHaveBeenCalled();
			expect(visit.searching).toBe(false);
		}
	);

	it('Search opened any other way ends the visit', async () => {
		const { visit, task } = held();
		await visit.navigated(go('/move', '/search'));
		expect(task.leave).toHaveBeenCalled();
		expect(visit.task).toBeNull();
	});
});
