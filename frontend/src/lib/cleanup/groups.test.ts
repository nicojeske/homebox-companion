import { describe, expect, it } from 'vitest';
import type { GroupMember, ProblemGroup, TagMember } from '$lib/api/cleanup';
import {
	groupDismissals,
	groupReasonText,
	groupSubline,
	groupTitle,
	itemCountText,
} from './groups';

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

const tag = (tagId: string, name: string, itemCount = 1): TagMember => ({ tagId, name, itemCount });
const tagGroup = (tags: TagMember[], reasons = ['name']): ProblemGroup => ({
	kind: 'messy_tag',
	id: tags[0].tagId,
	members: [],
	tags,
	reasons,
});

describe('Messy tags groups', () => {
	it('titles a set by its size and first Tag, an unused Tag by name', () => {
		expect(groupTitle(tagGroup([tag('1', 'Cabels'), tag('2', 'Cables')]))).toBe('2 tags: Cabels');
		expect(groupTitle(tagGroup([tag('4', 'Orphan', 0)], ['unused']))).toBe('Unused tag: Orphan');
	});

	it('dismisses a set as every pair of Tag ids and an unused Tag as one Tag id', () => {
		const list = groupDismissals(tagGroup([tag('a', 'A'), tag('b', 'B'), tag('c', 'C')]));
		expect(list).toEqual([
			{ kind: 'messy_tag', subject: ['a', 'b'] },
			{ kind: 'messy_tag', subject: ['a', 'c'] },
			{ kind: 'messy_tag', subject: ['b', 'c'] },
		]);
		expect(groupDismissals(tagGroup([tag('t4', 'Orphan', 0)], ['unused']))).toEqual([
			{ kind: 'unused_tag', subject: ['t4'] },
		]);
	});

	it('says why in words', () => {
		expect(groupReasonText(tagGroup([tag('1', 'A'), tag('2', 'B')]))).toBe('Similar name');
		expect(groupReasonText(tagGroup([tag('4', 'Orphan', 0)], ['unused']))).toBe(
			'No item has this Tag'
		);
	});

	it('counts items in words and lists a set with its counts', () => {
		expect(itemCountText(0)).toBe('No items');
		expect(itemCountText(1)).toBe('1 item');
		expect(itemCountText(3)).toBe('3 items');
		expect(groupSubline(tagGroup([tag('1', 'Cabels', 3), tag('2', 'Cables', 1)]))).toBe(
			'Cabels: 3 items, Cables: 1 item'
		);
		expect(groupSubline(tagGroup([tag('4', 'Orphan', 0)], ['unused']))).toBe(
			'No item has this Tag'
		);
		expect(groupSubline(group(['a', 'b'], ['name']))).toBe('Similar name');
	});
});
