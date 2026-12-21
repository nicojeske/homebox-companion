import { describe, expect, it } from 'vitest';
import { Selection } from './selection.svelte';

const item = (id: string) => ({ id, name: id.toUpperCase() });
const rows = ['a', 'b', 'c', 'd', 'e'].map(item);

describe('Selection toggle and count', () => {
	it('ticks and unticks an item, keeping the item for the bulk labels', () => {
		const s = new Selection<{ id: string; name: string }>();
		s.toggle(rows[0]);
		expect(s.has('a')).toBe(true);
		expect(s.count).toBe(1);
		expect(s.items).toEqual([rows[0]]);
		s.toggle(rows[0]);
		expect(s.has('a')).toBe(false);
		expect(s.count).toBe(0);
	});

	it('keeps ticks across lists: 3 from one query plus 2 from another read 5', () => {
		const s = new Selection();
		['a', 'b', 'c'].forEach((id) => s.toggle(item(id)));
		['x', 'y'].forEach((id) => s.toggle(item(id)));
		expect(s.count).toBe(5);
		expect(s.ids).toEqual(['a', 'b', 'c', 'x', 'y']);
	});
});

describe('Selection range', () => {
	it('ticks everything between the last ticked row and the clicked one', () => {
		const s = new Selection();
		s.toggle(rows[1]);
		s.range(rows, 'd');
		expect(s.ids).toEqual(['b', 'c', 'd']);
	});

	it('works upwards too', () => {
		const s = new Selection();
		s.toggle(rows[3]);
		s.range(rows, 'a');
		expect(s.ids.sort()).toEqual(['a', 'b', 'c', 'd']);
	});

	it('with no anchor, or an anchor not in the list, ticks just the clicked row', () => {
		const s = new Selection();
		s.range(rows, 'c');
		expect(s.ids).toEqual(['c']);
		const t = new Selection();
		t.toggle(item('zzz'));
		t.range(rows, 'b');
		expect(t.has('b')).toBe(true);
		expect(t.has('c')).toBe(false);
	});

	it('moves the anchor to the clicked row', () => {
		const s = new Selection();
		s.toggle(rows[0]);
		s.range(rows, 'b');
		s.range(rows, 'e');
		expect(s.count).toBe(5);
	});
});

describe('Selection select all', () => {
	it('adds every given item and keeps what was ticked before', () => {
		const s = new Selection();
		s.toggle(item('gone-one'));
		s.selectAll(rows);
		expect(s.count).toBe(6);
	});

	it('is all ticked only when every id of the query is in the selection', () => {
		const s = new Selection();
		const ids = rows.map((r) => r.id);
		expect(s.isAllTicked(ids)).toBe(false);
		s.selectAll(rows);
		expect(s.isAllTicked(ids)).toBe(true);
		s.toggle(rows[2]);
		expect(s.isAllTicked(ids)).toBe(false);
	});

	it('an empty query is never all ticked', () => {
		expect(new Selection().isAllTicked([])).toBe(false);
	});

	it('Clear all unticks only the query’s items, other ticks stay', () => {
		const s = new Selection();
		s.toggle(item('other'));
		s.selectAll(rows);
		s.untickAll(rows.map((r) => r.id));
		expect(s.ids).toEqual(['other']);
	});
});

describe('Selection lifetime', () => {
	it('select mode is on from enter, and leave clears the ticks too', () => {
		const s = new Selection();
		expect(s.active).toBe(false);
		s.enter();
		expect(s.active).toBe(true);
		s.toggle(rows[0]);
		s.leave();
		expect(s.active).toBe(false);
		expect(s.count).toBe(0);
	});

	it('ticking an item enters select mode (desk checkboxes have no separate mode)', () => {
		const s = new Selection();
		s.toggle(rows[0]);
		expect(s.active).toBe(true);
	});

	it('clear drops the ticks but stays in select mode', () => {
		const s = new Selection();
		s.enter();
		s.toggle(rows[0]);
		s.clear();
		expect(s.count).toBe(0);
		expect(s.active).toBe(true);
	});

	it('retain keeps only the given ids (failed items stay selected after a run)', () => {
		const s = new Selection();
		s.selectAll(rows);
		s.retain(['b', 'zzz']);
		expect(s.ids).toEqual(['b']);
	});
});
