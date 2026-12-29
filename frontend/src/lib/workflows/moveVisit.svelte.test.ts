import { describe, expect, it, vi } from 'vitest';
import type { MoveTask } from './moveTask.svelte';
import { MoveVisit } from './moveVisit.svelte';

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
