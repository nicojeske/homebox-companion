import { describe, expect, it } from 'vitest';
import type { GroupMember, ProblemGroup } from '$lib/api/cleanup';
import { groupDismissals, groupReasonText, groupTitle, pairDismissals } from './groups';

const member = (itemId: string, name = 'USB-C Kabel'): GroupMember => ({
	itemId,
	name,
	imageId: null,
	assetId: '',
	path: ['Garage'],
	room: null,
});
const group = (ids: string[], reasons = ['name'], name?: string): ProblemGroup => ({
	kind: 'duplicate',
	id: ids[0],
	members: ids.map((id) => member(id, name)),
	reasons,
});

describe('Cleanup groups', () => {
	it('titles a duplicate group by its size and its first name', () => {
		expect(groupTitle(group(['a', 'b', 'c']))).toBe('3 items: USB-C Kabel');
		expect(groupTitle(group(['a', 'b']))).toBe('2 items: USB-C Kabel');
	});

	it('dismisses a group as every pair in it, n(n-1)/2 of them', () => {
		const list = groupDismissals(group(['a', 'b', 'c', 'd', 'e']));
		expect(list).toHaveLength(10);
		expect(list).toContainEqual({ kind: 'duplicate', subject: ['a', 'e'] });
		expect(list).toContainEqual({ kind: 'duplicate', subject: ['c', 'd'] });
		expect(new Set(list.map((d) => d.subject.join())).size).toBe(10);
	});

	it('says why in words, strongest reason first', () => {
		expect(groupReasonText(group(['a', 'b'], ['barcode', 'name']))).toBe(
			'Same barcode, similar name'
		);
		expect(groupReasonText(group(['a', 'b'], ['serial']))).toBe('Same serial number');
		expect(groupReasonText(group(['a', 'b'], ['name']))).toBe('Similar name');
	});
});

describe('pairDismissals', () => {
	it('pairs every id with every later one', () => {
		expect(pairDismissals(['a', 'b', 'c'])).toEqual([
			{ kind: 'duplicate', subject: ['a', 'b'] },
			{ kind: 'duplicate', subject: ['a', 'c'] },
			{ kind: 'duplicate', subject: ['b', 'c'] },
		]);
		expect(pairDismissals(['a'])).toEqual([]);
	});
});
