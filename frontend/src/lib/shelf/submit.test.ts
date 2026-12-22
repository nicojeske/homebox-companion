import { describe, expect, it } from 'vitest';
import { newSessionRecord } from '$lib/services/shelfSessionStore';
import { buildCards } from './cards.svelte';
import { blockerLine, cardBlockers, photoIssueText, submitState } from './submit';
import { addTile, newTile, setTileResult } from './tiles';

const make = (id: string, name: string) => {
	const [c] = buildCards([{ name } as never], {
		tile: newTile(`t${id}`, 'p'),
		location: { id: 'l', path: 'A' },
		lookup: null,
		knownTags: [],
		defaultTag: null,
	});
	return { ...c, id };
};

describe('submit state', () => {
	it('a card without a name is a No name blocker until it has one', () => {
		const c = make('a', '');
		expect(cardBlockers(c)).toEqual(['noName']);
		c.form.fields.name.value = 'Hinge';
		expect(cardBlockers(c)).toEqual([]);
	});

	it('the bar line counts blocked cards and lists only the kinds that apply', () => {
		const record = {
			...newSessionRecord('l', 'review', 0),
			cards: [make('a', ''), make('b', ' '), make('c', 'X')],
		};
		expect(blockerLine(submitState(record))).toBe('2 need a look before Submit all (No name)');
		record.cards[0].form.fields.name.value = 'A';
		record.cards[1].form.fields.name.value = 'B';
		expect(blockerLine(submitState(record))).toBeNull();
	});

	it('a card that still looks like an earlier one blocks Submit all and is listed in the line', () => {
		const record = {
			...newSessionRecord('l', 'review', 0),
			cards: [make('a', 'Hinge'), make('b', 'Hinge'), make('c', '')],
		};
		const results = {
			b: { candidates: [], matches: [{ cardId: 'a', reasons: ['name' as const] }] },
		};
		const state = submitState(record, results as never);
		expect(state.blocked.map((c) => c.id)).toEqual(['b', 'c']);
		expect(blockerLine(state)).toBe(
			'2 need a look before Submit all (Looks like another card, No name)'
		);
		record.cards[1].differentFrom = ['a'];
		expect(blockerLine(submitState(record, results as never))).toBe(
			'1 needs a look before Submit all (No name)'
		);
	});

	it('tells failed, photo-issue and finished cards apart', () => {
		const record = {
			...newSessionRecord('l', 'review', 0),
			cards: [make('a', 'A'), make('b', 'B'), make('c', 'C')],
		};
		record.cards[0].submit = { error: 'No connection' };
		record.cards[1].submit = {
			item: { id: 'i', name: 'B', assetId: null },
			photosLeft: ['p'],
			photoTotal: 3,
		};
		record.cards[2].submit = { item: { id: 'j', name: 'C', assetId: null }, photosLeft: [] };
		const state = submitState(record);
		expect(state.failed.map((c) => c.id)).toEqual(['a']);
		expect(state.photoIssues.map((c) => c.id)).toEqual(['b']);
		expect(state.allAdded).toBe(false);
		expect(photoIssueText(record.cards[1])).toBe("1 of 3 photos didn't upload");
		expect(photoIssueText(record.cards[2])).toBeNull();
	});

	it('Done is open only when every item exists and no card still owes photos', () => {
		const a = make('a', 'Hinge');
		a.submit = {
			item: { id: 'i', name: 'Hinge', assetId: null },
			photosLeft: ['p'],
			photoTotal: 1,
		};
		const record = { ...newSessionRecord('l', 'review', 0), cards: [a] };
		const owed = submitState(record);
		expect(owed.allAdded).toBe(true);
		expect(owed.finished).toBe(false);
		a.submit.photosLeft = [];
		expect(submitState(record).finished).toBe(true);
	});

	it('tiles without items block and are counted, with or without cards', () => {
		const record = newSessionRecord('l', 'review', 0);
		const failed = addTile(record, 'p1');
		const empty = addTile(record, 'p2');
		const unread = addTile(record, 'p3');
		setTileResult(record, failed.id, { failed: true });
		setTileResult(record, empty.id, { cards: [] });
		expect(submitState(record).needLook).toBe(3);
		expect(blockerLine(submitState(record))).toBe(
			'3 need a look before Submit all (Tile without items)'
		);
		setTileResult(record, failed.id, { cards: [make('a', '')] });
		setTileResult(record, empty.id, { cards: [make('b', 'Pen')] });
		expect(blockerLine(submitState(record))).toBe(
			'2 need a look before Submit all (No name, Tile without items)'
		);
		setTileResult(record, unread.id, { cards: [make('c', 'Saw')] });
		record.cards.find((c) => c.id === 'a')!.form.fields.name.value = 'Hinge';
		expect(blockerLine(submitState(record))).toBeNull();
	});

	it('a tile without items holds Done back though every card has its item', () => {
		const a = make('a', 'Hinge');
		a.submit = { item: { id: 'i', name: 'Hinge', assetId: null }, photosLeft: [] };
		const record = { ...newSessionRecord('l', 'review', 0), cards: [a] };
		addTile(record, 'p9');
		const state = submitState(record);
		expect(state).toMatchObject({ allAdded: true, finished: false });
		expect(blockerLine(state)).toBe('1 needs a look before Done (Tile without items)');
	});
});
