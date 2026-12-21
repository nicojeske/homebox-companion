import { describe, expect, it } from 'vitest';
import { capCount, CLEANUP_KINDS, cleanupHref, DESK_KINDS, kindById, WALK_KINDS } from './kinds';

describe('Cleanup kinds', () => {
	it('lists the three walk kinds and five desk kinds in home order', () => {
		expect(WALK_KINDS.map((k) => k.label)).toEqual(['Not tagged', 'No photo', 'In a catch-all']);
		expect(DESK_KINDS.map((k) => k.label)).toEqual([
			'Likely duplicates',
			'Shared asset ID',
			'Vague names',
			'Messy tags',
			'Messy locations',
		]);
		expect(CLEANUP_KINDS).toHaveLength(8);
	});

	it("labels each item kind's dismissal as the spec words it", () => {
		const label = (id: string) => kindById(id)?.dismissLabel;
		expect(label('notTagged')).toBe("Won't tag this");
		expect(label('noPhoto')).toBe('No photo on purpose');
		expect(label('catchAll')).toBe('Fine where it is');
		expect(label('vague')).toBe('Name is fine');
	});

	it('maps route ids to the server kinds of the item problems', () => {
		expect(kindById('notTagged')?.problem).toBe('not_tagged');
		expect(kindById('vague')?.problem).toBe('vague_name');
		expect(kindById('duplicates')?.problem).toBeUndefined();
		expect(kindById('nonsense')).toBeUndefined();
	});

	it('files the dismissals of a desk kind of groups under it', () => {
		expect(kindById('locations')?.groups).toBe('location');
		expect(kindById('locations')?.dismissals).toEqual(['messy_location', 'empty_location']);
		expect(kindById('locations')?.built).toBe(true);
	});

	it('caps counts at 99+', () => {
		expect(capCount(7)).toBe('7');
		expect(capCount(99)).toBe('99');
		expect(capCount(100)).toBe('99+');
	});

	it('builds links that keep the scope', () => {
		expect(cleanupHref()).toBe('/cleanup');
		expect(cleanupHref('noPhoto')).toBe('/cleanup/noPhoto');
		expect(cleanupHref('noPhoto', 'abc', 'loc 1')).toBe('/cleanup/noPhoto/abc?in=loc%201');
		expect(cleanupHref(undefined, undefined, 'x')).toBe('/cleanup?in=x');
	});
});
