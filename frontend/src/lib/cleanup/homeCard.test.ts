import { describe, expect, it } from 'vitest';
import type { CleanupOverview } from '$lib/api/cleanup';
import { cleanupCard } from './homeCard';

const overview = (
	counts: Record<string, number>,
	rooms: CleanupOverview['rooms'] = {}
): CleanupOverview => ({
	counts,
	total: Object.values(counts).reduce((a, b) => a + b, 0),
	rooms,
	dismissed: 0,
	building: false,
});

describe('cleanupCard', () => {
	it('is no card until the first answer, and none when nothing is open', () => {
		expect(cleanupCard(null, { touch: true })).toBeNull();
		expect(cleanupCard(overview({ no_photo: 0 }), { touch: true })).toBeNull();
	});

	it('shows the total and the three biggest kinds, biggest first', () => {
		const card = cleanupCard(
			overview({ no_photo: 5, not_tagged: 12, catch_all: 2, vague_name: 7, duplicate: 1 }),
			{ touch: false }
		);
		expect(card?.count).toBe(27);
		expect(card?.kinds).toEqual([
			{ label: 'Not tagged', count: 12 },
			{ label: 'Vague names', count: 7 },
			{ label: 'No photo', count: 5 },
		]);
		expect(card?.breakdown).toBe('Not tagged 12 · Vague names 7 · No photo 5');
	});

	it('breaks a tie in the order of the kinds on Cleanup', () => {
		const card = cleanupCard(
			overview({ vague_name: 3, no_photo: 3, not_tagged: 3, catch_all: 3 }),
			{
				touch: false,
			}
		);
		expect(card?.kinds.map((k) => k.label)).toEqual(['Not tagged', 'No photo', 'In a catch-all']);
	});

	it('offers a Walk chip for the Room with the most walk problems on touch only', () => {
		const rooms = {
			not_tagged: [
				{ id: 'k', name: 'Kitchen', count: 4 },
				{ id: 'g', name: 'Garage', count: 3 },
			],
			no_photo: [{ id: 'g', name: 'Garage', count: 3 }],
			vague_name: [{ id: 'o', name: 'Office', count: 99 }],
		};
		const counts = { not_tagged: 7, no_photo: 3, vague_name: 99 };
		expect(cleanupCard(overview(counts, rooms), { touch: true })?.walk).toEqual({
			id: 'g',
			name: 'Garage',
			count: 6,
		});
		expect(cleanupCard(overview(counts, rooms), { touch: false })?.walk).toBeNull();
	});

	it('has no Walk chip when no Room has walk problems', () => {
		const card = cleanupCard(overview({ vague_name: 2 }), { touch: true });
		expect(card?.walk).toBeNull();
	});
});
