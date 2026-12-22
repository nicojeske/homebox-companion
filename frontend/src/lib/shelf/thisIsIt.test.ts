import { describe, expect, it, vi } from 'vitest';
import type { DuplicateCandidate } from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import { newSessionRecord, type ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { ItemDetail } from '$lib/types';
import { buildCards } from '$lib/shelf/cards.svelte';
import { newTile } from '$lib/shelf/tiles';
import { ShelfSubmit, type SubmitDeps } from '$lib/workflows/shelfSubmit.svelte';
import { ShelfThisIsIt } from '$lib/workflows/shelfThisIsIt.svelte';
import { dismissExisting, existingCount, existingOf } from './duplicates';
import { leftOutRows, putBack } from './leftOut';
import { blockerLine, submitState } from './submit';
import { haveEntries, planForCard, willText } from './thisIsIt';

const candidate = (id: string, name = 'Bosch Drill'): DuplicateCandidate =>
	({ id, name, reasons: ['name'], state: { status: 'home' } }) as DuplicateCandidate;

function item(over: Partial<ItemDetail> = {}): ItemDetail {
	return {
		id: 'old',
		name: 'Bosch Drill',
		assetId: '',
		serialNumber: '',
		parent: { id: 'garage', name: 'Garage' },
		fields: [],
		attachments: [],
		state: { status: 'home', loan: null },
		...over,
	} as ItemDetail;
}

function card(id: string, name: string, photoIds: string[] = ['p1'], serial = '') {
	const [c] = buildCards([{ name, serial_number: serial } as never], {
		tile: { ...newTile(`t-${id}`, photoIds[0]), photoIds },
		location: { id: 'shelf', path: 'Garage › Shelf 2' },
		lookup: null,
		knownTags: [],
		defaultTag: null,
	});
	return { ...c, id };
}

const shelf = { id: 'shelf', path: 'Garage › Shelf 2' };

describe('planForCard (checklist to Update mapping)', () => {
	it('words the Move line "here" and offers photos, tag, fields for an untagged item elsewhere', () => {
		const c = card('a', 'Drill', ['p1', 'p2'], 'SN-1');
		c.form.fields.assetTag.value = '001-312';
		const lines = planForCard(c, shelf, item());
		expect(lines.map((l) => l.label)).toEqual([
			'Add my 2 photos',
			'Put tag 001-312 on it',
			expect.stringMatching(/^Fill .*Serial/),
			'Move it here',
		]);
		expect(willText(lines)).toMatch(/^moves here, \+2 photos, \+tag, fills /);
	});

	it('the card tag becomes a spare when the item is tagged; same place and home: no move', () => {
		const c = card('a', 'Drill');
		c.form.fields.assetTag.value = '001-312';
		const lines = planForCard(
			c,
			shelf,
			item({ assetId: '001-001', parent: { id: 'shelf', name: 'x' } as never })
		);
		expect(lines.map((l) => l.key)).toEqual(['photos']);
		expect(willText(lines)).toBe('+1 photo');
	});

	it('gone and lent items get the state wording', () => {
		const c = card('a', 'Drill');
		const gone = planForCard(c, shelf, item({ state: { status: 'gone' } as never }));
		expect(gone.at(-1)?.label).toBe('Bring it back and move it here');
		const lent = planForCard(c, shelf, item({ state: { status: 'lent' } as never }));
		expect(lent.at(-1)?.label).toBe('Mark returned and move it here');
		const same = planForCard(
			c,
			shelf,
			item({ state: { status: 'gone' } as never, parent: { id: 'shelf', name: 'x' } as never })
		);
		expect(same.at(-1)?.label).toBe('Bring it back');
		expect(willText(same)).toBe('brought back, +1 photo');
	});

	it('unticked lines are left out of the will text', () => {
		const lines = planForCard(card('a', 'Drill'), shelf, item());
		lines[0].checked = false;
		expect(willText(lines)).toBe('moves here');
		lines[1].checked = false;
		expect(willText(lines)).toBe('nothing new');
	});
});

describe('Likely duplicate on a card', () => {
	const record = (): ShelfSessionRecord => ({
		...newSessionRecord('shelf', 'review', 0),
		cards: [card('a', 'Drill'), card('b', 'Saw')],
	});
	const results = {
		a: { id: 'a', candidates: [candidate('old'), candidate('old2')], matches: [] },
	};

	it('blocks Submit all and is named in the need-a-look line', () => {
		const r = record();
		expect(existingOf(r, results, 'a')).toMatchObject({ more: 1 });
		expect(existingCount(r, results)).toBe(1);
		expect(blockerLine(submitState(r, results))).toBe(
			'1 needs a look before Submit all (Likely duplicate)'
		);
	});

	it("It's a different item clears the warning, for the shown items only", () => {
		const r = record();
		dismissExisting(r, 'a', ['old', 'old2']);
		expect(existingOf(r, results, 'a')).toBeNull();
		expect(blockerLine(submitState(r, results))).toBeNull();
		const fresh = { a: { id: 'a', candidates: [candidate('new')], matches: [] } };
		expect(existingOf(r, fresh, 'a')).not.toBeNull();
	});
});

describe('Update this item on a card, then Submit all', () => {
	function flow(r: ShelfSessionRecord, got: ItemDetail = item()) {
		return new ShelfThisIsIt({
			getItem: async () => got,
			record: () => r,
			update: (fn) => fn(r),
			pathOf: () => 'Garage › Shelf 2',
			error: vi.fn(),
		});
	}

	it('Apply on Submit all moves the card to Left out as "already have it · will update"', async () => {
		const r: ShelfSessionRecord = {
			...newSessionRecord('shelf', 'review', 0),
			cards: [card('a', 'Drill', ['p1']), card('b', 'Saw')],
		};
		const f = flow(r);
		expect(await f.begin('a', candidate('old'))).toBe(true);
		expect(f.apply()).toBe(true);

		expect(r.cards.map((c) => c.id)).toEqual(['b']);
		expect(leftOutRows(r)[0].reason).toBe('already have it · will update: moves here, +1 photo');
		expect(putBack(r, 'a')).toBe(true);
		expect(r.cards.map((c) => c.id).sort()).toEqual(['a', 'b']);
	});

	function runner(r: ShelfSessionRecord) {
		const calls: string[] = [];
		const deps: SubmitDeps = {
			session: {
				record: r,
				update: (fn) => fn(r),
				photoBlob: async (id) => new Blob([id], { type: 'image/jpeg' }),
			},
			quickAdd: async (body) => {
				calls.push(`create ${body.name}`);
				return { item: { id: `i-${body.name}`, name: body.name, assetId: null }, movedFrom: null };
			},
			upload: async (itemId, file, { primary }) => {
				calls.push(`upload ${itemId} ${(await file.text()).trim()} primary=${primary}`);
			},
			updateItem: async (id, lines) => {
				calls.push(`update ${id} ${willText(lines)}`);
			},
			refresh: vi.fn(),
			rememberLocation: vi.fn(),
			pathOf: () => 'Garage › Shelf 2',
		};
		return { submit: new ShelfSubmit(deps), calls, deps };
	}

	it('updates the existing item, uploads without claiming primary, counts it as updated', async () => {
		const r: ShelfSessionRecord = {
			...newSessionRecord('shelf', 'review', 0),
			cards: [card('a', 'Drill', ['p1']), card('b', 'Saw', ['p2'])],
		};
		const f = flow(r);
		await f.begin('a', candidate('old', 'Bosch Drill'));
		f.apply();
		const t = runner(r);

		expect(await t.submit.run()).toBe('done');

		expect(t.calls).toEqual([
			'create Saw',
			'upload i-Saw p2 primary=true',
			'update old moves here, +1 photo',
			'upload old p1 primary=false',
		]);
		expect(haveEntries(r)[0].card.submit?.item).toMatchObject({ id: 'old', updated: true });
		expect(t.submit.finish()).toMatchObject({
			added: [{ id: 'i-Saw' }],
			updated: [{ id: 'old', name: 'Bosch Drill' }],
		});
		expect(leftOutRows(r)[0]).toMatchObject({ updated: true, error: null });
	});

	it('sends no photos when Add my photos is unticked; a failed update shows and Retry runs it again', async () => {
		const r: ShelfSessionRecord = {
			...newSessionRecord('shelf', 'review', 0),
			cards: [card('a', 'Drill', ['p1'])],
		};
		const f = flow(r);
		await f.begin('a', candidate('old'));
		f.toggle('photos');
		f.apply();
		const t = runner(r);
		let fail = true;
		t.deps.updateItem = async (id, lines) => {
			if (fail) throw new Error('No connection');
			t.calls.push(`update ${id} ${willText(lines)}`);
		};
		const submit = new ShelfSubmit(t.deps);

		expect(await submit.run()).toBe('stopped');
		expect(leftOutRows(r)[0].error).toBe('No connection');

		fail = false;
		expect(await submit.run()).toBe('done');
		expect(t.calls).toEqual(['update old moves here']);
	});

	it('a 409 (the item has all of it already) is not a failure', async () => {
		const r: ShelfSessionRecord = {
			...newSessionRecord('shelf', 'review', 0),
			cards: [card('a', 'Drill', [])],
		};
		const f = flow(r);
		await f.begin('a', candidate('old'));
		f.apply();
		const t = runner(r);
		t.deps.updateItem = async () => {
			throw new ApiError(409, 'Nothing to write');
		};

		expect(await new ShelfSubmit(t.deps).run()).toBe('done');
	});
});
