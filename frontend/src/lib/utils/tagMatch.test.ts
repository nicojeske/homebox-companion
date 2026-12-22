import { describe, expect, it } from 'vitest';
import {
	editDistance,
	isNearDuplicate,
	matchKey,
	normalise,
	pickerRows,
	resolveTagName,
} from './tagMatch';
// Shared with the server's tests/test_near_duplicates.py so both rules agree.
import cases from './nearDuplicateCases.json';
import { RECENT_TAGS_KEY, loadRecentTags, recordRecentTags, withPicked } from './recentTags';

const tag = (id: string, name: string) => ({ id, name });

describe('the shared near-duplicate cases', () => {
	it.each(cases.matchKey)('matchKey of "$name" is "$key"', ({ name, key }) => {
		expect(matchKey(name)).toBe(key);
	});
	it.each(cases.nearDuplicate)('"$a" and "$b" near: $near', ({ a, b, near }) => {
		expect(isNearDuplicate(a, b)).toBe(near);
	});
});
const TAGS = [
	tag('1', 'Power-Tools'),
	tag('2', 'Kitchen'),
	tag('3', 'Garden Hose'),
	tag('4', 'Cable'),
];

describe('normalise', () => {
	it('lower-cases, trims, drops punctuation and collapses spaces', () => {
		expect(normalise('  Power -  Tools ')).toBe('power tools');
		expect(normalise('A_B.C,D/E&F')).toBe('abcdef');
		expect(normalise('a   b')).toBe('a b');
	});
	it('compares names without spaces', () => {
		expect(matchKey('power tools')).toBe(matchKey('Power-Tools'));
	});
});

describe('near duplicates', () => {
	it('counts an edit distance of 2 or less for names of 5+ characters', () => {
		expect(editDistance('kitten', 'sitting')).toBe(3);
		expect(isNearDuplicate('Kitchn', 'Kitchen')).toBe(true);
		expect(isNearDuplicate('Kitcn', 'Kitchen')).toBe(true);
		expect(isNearDuplicate('Kitchenware', 'Kitchen')).toBe(false);
	});
	it('does not apply the distance rule to short names', () => {
		expect(isNearDuplicate('cat', 'cut')).toBe(false);
		expect(isNearDuplicate('cabl', 'cable')).toBe(false);
	});
	it('counts a trailing s or es apart, also for short names', () => {
		expect(isNearDuplicate('Cables', 'Cable')).toBe(true);
		expect(isNearDuplicate('Box', 'Boxes')).toBe(true);
		expect(isNearDuplicate('Cat', 'Cats')).toBe(true);
		expect(isNearDuplicate('Cats', 'Cat')).toBe(true);
	});
	it('is not a duplicate of itself', () => {
		expect(isNearDuplicate('power tools', 'Power-Tools')).toBe(false);
	});
});

describe('resolveTagName', () => {
	it('picks the existing Tag a name normalises to', () => {
		expect(resolveTagName('power tools', TAGS)).toEqual({ kind: 'existing', tag: TAGS[0] });
		expect(resolveTagName(' POWER_TOOLS ', TAGS)).toEqual({ kind: 'existing', tag: TAGS[0] });
	});
	it('flags Create with the close Tag first', () => {
		expect(resolveTagName('Powertool', TAGS)).toEqual({
			kind: 'create',
			name: 'Powertool',
			nearDuplicates: [TAGS[0]],
		});
	});
	it('offers a plain Create when nothing is close', () => {
		expect(resolveTagName('Bicycle  parts', TAGS)).toEqual({
			kind: 'create',
			name: 'Bicycle parts',
			nearDuplicates: [],
		});
	});
	it('is empty for blank or punctuation-only input', () => {
		expect(resolveTagName(' - ', TAGS)).toEqual({ kind: 'empty' });
	});
});

describe('pickerRows', () => {
	const none = new Set<string>();
	it('shows Recent then Most used with an empty box, skipping chosen and vanished Tags', () => {
		const recent = [tag('2', 'Kitchen'), tag('4', 'Cable'), tag('9', 'Gone')];
		const rows = pickerRows('', TAGS, new Set(['4']), recent);
		expect(rows[0]).toEqual({ kind: 'tag', tag: TAGS[1], group: 'Recent' });
		expect(rows.slice(1).map((r) => r.kind === 'tag' && r.group)).toEqual(
			rows.slice(1).map(() => 'Most used')
		);
		const ids = rows.map((r) => r.kind === 'tag' && r.tag.id);
		expect(ids).not.toContain('4');
		expect(new Set(ids).size).toBe(ids.length);
	});
	it('has no Create row when the name normalises to a Tag', () => {
		const rows = pickerRows('power tools', TAGS, none, []);
		expect(rows).toEqual([{ kind: 'tag', tag: TAGS[0] }]);
	});
	it('puts the close Tag before Create, flagged', () => {
		const rows = pickerRows('Powertool', TAGS, none, []);
		expect(rows[0]).toEqual({ kind: 'tag', tag: TAGS[0] });
		expect(rows[1]).toEqual({ kind: 'create', name: 'Powertool', nearDuplicates: [TAGS[0]] });
	});
	it('matches by case-insensitive contains', () => {
		const rows = pickerRows('hose', TAGS, none, []);
		expect(rows.map((r) => (r.kind === 'tag' ? r.tag.id : 'create'))).toEqual(['3', 'create']);
	});
	it('does not flag Create with a close Tag that is already a chip', () => {
		const rows = pickerRows('Powertool', TAGS, new Set(['1']), []);
		expect(rows).toEqual([{ kind: 'create', name: 'Powertool', nearDuplicates: [] }]);
	});
	it('offers no Create when the matching Tag is already chosen', () => {
		expect(pickerRows('kitchen', TAGS, new Set(['2']), [])).toEqual([]);
	});
});

describe('Recent', () => {
	const t = (n: number) => tag(String(n), `T${n}`);
	it('puts the newest first, once, at most 8', () => {
		const recent = [1, 2, 3, 4, 5, 6, 7, 8].map(t);
		const next = withPicked(recent, [t(3), t(9)]);
		expect(next.map((x) => x.id)).toEqual(['9', '3', '1', '2', '4', '5', '6', '7']);
	});
	it('stores only id and name', () => {
		const full = { id: '1', name: 'A', color: 'red' } as unknown as ReturnType<typeof t>;
		expect(withPicked([], [full])).toEqual([{ id: '1', name: 'A' }]);
	});
	it('keeps pick order, last picked first', () => {
		expect(withPicked([], [t(1), t(2)]).map((x) => x.id)).toEqual(['2', '1']);
	});
	it('persists per device and ignores bad data', () => {
		const store = new Map<string, string>();
		const storage = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v),
		} as unknown as Storage;
		recordRecentTags([t(1)], storage);
		recordRecentTags([t(2)], storage);
		expect(loadRecentTags(storage).map((x) => x.id)).toEqual(['2', '1']);
		store.set(RECENT_TAGS_KEY, '{oops');
		expect(loadRecentTags(storage)).toEqual([]);
		expect(loadRecentTags(null)).toEqual([]);
	});
});
