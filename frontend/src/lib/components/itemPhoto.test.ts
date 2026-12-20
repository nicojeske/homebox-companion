import { describe, expect, it } from 'vitest';
import { photoTile } from './itemPhoto';

describe('photoTile: the real-photo rule', () => {
	it('shows the real photo when the item has one', () => {
		expect(photoTile('blob:http://localhost/abc')).toEqual({
			kind: 'photo',
			src: 'blob:http://localhost/abc',
		});
	});

	it.each([null, undefined, '', '   '])(
		'shows a stand-in tile when there is no photo (%j)',
		(src) => {
			expect(photoTile(src)).toEqual({ kind: 'stand-in' });
		}
	);

	it('falls back to the stand-in tile when the photo failed to load', () => {
		expect(photoTile('blob:http://localhost/gone', { failed: true })).toEqual({ kind: 'stand-in' });
	});
});
