import { describe, expect, it } from 'vitest';
import {
	notTaggedFirst,
	notTaggedMark,
	titleMatchFirst,
	replaceQuestion,
	type PickerItem,
} from './itemPicker';

const item = (id: string, assetId: string | null): PickerItem => ({
	id,
	name: id,
	assetId,
	quantity: 1,
	thumbnailId: null,
	path: [],
	state: { status: 'home', loan: null },
});

describe('notTaggedFirst', () => {
	it('puts not-Tagged items first and keeps each group in its order', () => {
		const ranked = notTaggedFirst(
			[
				item('a', '000-044'),
				item('b', '1000-005'),
				item('c', null),
				item('d', '000-312'),
				item('e', '000-000'),
			],
			''
		);
		expect(ranked.map((i) => i.id)).toEqual(['b', 'c', 'e', 'a', 'd']);
	});

	it('does not change its input', () => {
		const input = [item('a', '000-044'), item('b', null)];
		notTaggedFirst(input, '');
		expect(input.map((i) => i.id)).toEqual(['a', 'b']);
	});
});

describe('notTaggedMark', () => {
	it('marks only items that are not Tagged', () => {
		expect(notTaggedMark(item('a', '1000-005'))).toBe('not tagged');
		expect(notTaggedMark(item('b', null))).toBe('not tagged');
		expect(notTaggedMark(item('c', '000-044'))).toBeNull();
	});
});

describe('replaceQuestion', () => {
	it('asks nothing of a not-Tagged item', () => {
		expect(replaceQuestion('001-312')(item('a', '1000-005'))).toBeNull();
	});

	it('asks to replace the old tag, which becomes spare', () => {
		const q = replaceQuestion('001-312')(item('a', '001-044'));
		expect(q?.title).toBe('Replace 001-044 with 001-312?');
		expect(q?.message).toBe('The old tag becomes spare.');
	});
});

describe('titleMatchFirst', () => {
	const named = (id: string, name: string): PickerItem => ({ ...item(id, null), name });
	const list = [
		named('a', 'Cordless Drill'),
		named('b', 'Stabilo Point 88 pens'),
		named('c', 'Pen holder'),
		named('d', 'Stabilo markers'),
	];

	it('puts items sharing words with the title first, most shared first', () => {
		const ranked = titleMatchFirst('STABILO Point 88 Fineliner')(list, '');
		expect(ranked.map((i) => i.id)).toEqual(['b', 'd', 'a', 'c']);
	});

	it('keeps the order when nothing matches or there is no title', () => {
		expect(titleMatchFirst('Garden hose')(list, '').map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
		expect(titleMatchFirst(null)(list, '').map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('does not change its input', () => {
		titleMatchFirst('stabilo')(list, '');
		expect(list.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
	});
});
