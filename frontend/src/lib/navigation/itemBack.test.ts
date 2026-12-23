import { describe, expect, it } from 'vitest';
import { itemBackLink, originLocationId } from './itemBack';

const link = (from: string | null, locationName?: string) =>
	itemBackLink(from, { searchHref: '/search?q=drill', locationName });

describe('itemBackLink', () => {
	it.each([
		['/add', 'Back to Add item'],
		['/', 'Back to Home'],
		['/cleanup', 'Back to Cleanup'],
		['/cleanup/not_tagged?room=k', 'Back to Cleanup'],
		['/shelf/done', 'Back to Done'],
		['/search?q=saw', 'Back to Search'],
	])('steps back to %s', (from, label) => {
		expect(link(from)).toEqual({ label, href: from, back: true });
	});

	it('names the location', () => {
		expect(link('/locations/l1', 'Shelf 2')).toEqual({
			label: 'Back to Shelf 2',
			href: '/locations/l1',
			back: true,
		});
		expect(link('/locations/l1')).toMatchObject({ label: 'Back to location', back: true });
	});

	it.each([null, '/items/other', '/tag/000-312', '/scan', '/move', '/locations'])(
		'falls back to Search from %s',
		(from) => {
			expect(link(from)).toEqual({
				label: 'Back to Search',
				href: '/search?q=drill',
				back: false,
			});
		}
	);
});

describe('originLocationId', () => {
	it('is the location a location page shows', () => {
		expect(originLocationId('/locations/l1')).toBe('l1');
		expect(originLocationId('/locations')).toBeNull();
		expect(originLocationId(null)).toBeNull();
	});
});
