import { describe, expect, it } from 'vitest';
import { groupDismissed } from './dismissedGroups';

const pair = (a: string, b: string, kind = 'duplicate') => ({ kind, subject: [a, b] });
const names = { a: 'USB-C Kabel', b: 'USB-C Kabel', c: 'USB-C Kabel', d: 'Drill', e: 'Drill' };

describe('groupDismissed', () => {
	it('folds the pairs of one connected group into one row that restores them all', () => {
		const list = [pair('a', 'b'), pair('a', 'c'), pair('b', 'c'), pair('d', 'e')];
		const rows = groupDismissed(list, names);
		expect(rows.map((r) => [r.name, r.dismissals.length])).toEqual([
			['3 items: USB-C Kabel', 3],
			['2 items: Drill', 1],
		]);
	});

	it('joins pairs that share an item into one component', () => {
		const rows = groupDismissed([pair('a', 'b'), pair('b', 'c')], names);
		expect(rows).toHaveLength(1);
		expect(rows[0].name).toBe('3 items: USB-C Kabel');
	});

	it('keeps kinds apart and names locations and Tags by their kind', () => {
		const rows = groupDismissed(
			[pair('a', 'b'), pair('a', 'b', 'messy_location'), pair('a', 'b', 'messy_tag')],
			names
		);
		expect(rows.map((r) => r.name)).toEqual([
			'2 items: USB-C Kabel',
			'2 locations: USB-C Kabel',
			'2 tags: USB-C Kabel',
		]);
	});

	it('gives every other dismissal a row of its own, in list order', () => {
		const rows = groupDismissed(
			[
				{ kind: 'no_photo', subject: ['d'] },
				pair('a', 'b'),
				{ kind: 'shared_asset_id', subject: ['000-123'] },
				{ kind: 'unused_tag', subject: ['zz'] },
			],
			names
		);
		expect(rows.map((r) => r.name)).toEqual([
			'Drill',
			'2 items: USB-C Kabel',
			'000-123',
			'A Tag that is gone',
		]);
	});

	it('says so when the first member is gone', () => {
		expect(groupDismissed([pair('x', 'y')], {})[0].name).toBe('2 items: An item that is gone');
	});
});
