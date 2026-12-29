import { describe, expect, it } from 'vitest';
import { byVisit, visitLabel } from './history';

const minute = 60_000;

describe('the earlier log by visit', () => {
	it('groups by the stored visit, and rows stored without one by how close they are', () => {
		const at = 1_000 * minute;
		const log = [
			{ at: at + 2, visit: at },
			{ at: at + 1, visit: at },
			{ at: at - minute },
			{ at: at - 2 * minute },
			{ at: at - 90 * minute },
		];
		expect(byVisit(log).map((v) => [v.at, v.entries.length])).toEqual([
			[at, 2],
			[at - 2 * minute, 2],
			[at - 90 * minute, 1],
		]);
	});

	it('names the day and time', () => {
		const now = new Date(2026, 11, 29, 16, 0).getTime();
		expect(visitLabel(new Date(2026, 11, 29, 9, 5).getTime(), now)).toBe('Today 09:05');
		expect(visitLabel(new Date(2026, 11, 28, 18, 30).getTime(), now)).toBe('Yesterday 18:30');
		expect(visitLabel(new Date(2026, 11, 21, 9, 10).getTime(), now)).toBe('Mon 21 Dec, 09:10');
	});
});
