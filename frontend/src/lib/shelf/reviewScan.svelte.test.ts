import { vi, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';
import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
import {
	newSessionRecord,
	type ShelfCardRecord,
	type ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { FIELD_NAMES } from '$lib/workflows/quickAddForm.svelte';
import type { ScannedCode } from '$lib/utils/scanCode';
import { markCard, markedCardId, tagCardId, tagLanded } from './cardMark';
import { newTile } from './tiles';
import { ReviewScan } from './reviewScan.svelte';

function card(id: string, values: Record<string, string> = {}): ShelfCardRecord {
	const fields = Object.fromEntries(
		FIELD_NAMES.map((n) => [
			n,
			{ value: values[n] ?? (n === 'quantity' ? '1' : ''), source: null, pills: [] },
		])
	);
	return {
		id,
		tileId: 't',
		photoIds: [],
		form: { fields, location: null, tags: [], lookup: null },
	} as never;
}

const hit = (code: string): BarcodeLookup => ({
	code,
	status: 'hit',
	product: { title: 'Hinge', brand: 'Acme', model: null, description: null } as never,
	cached: true,
	looked_up_at: null,
});

function setup(
	cards: ShelfCardRecord[],
	opts: {
		holders?: unknown[];
		marked?: string | null;
		asking?: () => boolean;
		/** The card Submit all is writing. */
		busy?: string;
		/** The lookup answers once this resolves. */
		answer?: Promise<void>;
		/** The item already owned that has the barcode. */
		owned?: () => Promise<string | null>;
	} = {}
) {
	const record: ShelfSessionRecord = newSessionRecord('L1', 'review', 0);
	record.cards = cards;
	record.marks.card = opts.marked ?? null;
	const notes: { message: string; undo?: () => void }[] = [];
	const warns: string[] = [];
	const looked: string[] = [];
	const scan = new ReviewScan({
		lookups: {
			get: async () => {
				throw new Error('none');
			},
			holdersOf: async (assetId) => ({ assetId, holders: (opts.holders ?? []) as never[] }),
			nextTag: async () => 100,
		},
		asking: opts.asking ?? (() => false),
		busy: (id) => id === opts.busy,
		record: () => record,
		update: (change) => change(record),
		pathOf: (id) => ({ L1: 'Garage', L2: 'Shed' })[id],
		owned: opts.owned ?? (async () => null),
		lookup: async (gtin) => {
			looked.push(gtin);
			await opts.answer;
			return hit(gtin);
		},
		notify: (message, undo) => notes.push({ message, undo }),
		warn: (m) => warns.push(m),
		show: (result) => cameraResult.show(result),
	});
	return { scan, record, notes, warns, looked };
}
const asset = (assetId: string) => ({ kind: 'asset', assetId }) as ScannedCode;
const gtin = (g: string) => ({ kind: 'barcode', gtin: g }) as ScannedCode;
const loc = (id: string) => ({ kind: 'location', locationId: id }) as ScannedCode;
const tagOf = (c: ShelfCardRecord) => c.form.fields.assetTag.value;
const held = [{ id: 'i1', name: 'Drill', isLocation: false }];

describe('the marked card', () => {
	it('starts on the first untagged card and skips tagged ones', () => {
		const { record } = setup([card('a', { assetTag: '000-001' }), card('b'), card('c')]);
		expect(markedCardId(record)).toBe('b');
	});

	it('Send scans here moves it, onto a tagged card too', () => {
		const { record } = setup([card('a'), card('b'), card('c', { assetTag: '000-009' })]);
		expect(markCard(record, 'b')).toBe(true);
		expect(markedCardId(record)).toBe('b');
		expect(markCard(record, 'c')).toBe(true);
		expect(markedCardId(record)).toBe('c');
	});

	it('with every card tagged and none chosen, the first card is marked', () => {
		const tagged = () => [card('a', { assetTag: '000-001' }), card('b', { assetTag: '000-002' })];
		expect(markedCardId(setup(tagged()).record)).toBe('a');
	});

	it('a card tagged after it was chosen untagged gives the mark up', () => {
		const { record } = setup([card('a'), card('b')]);
		markCard(record, 'a');
		record.cards[0]!.form.fields.assetTag.value = '000-001';
		expect(markedCardId(record)).toBe('b');
	});

	it('stays on the card a scan tagged; the next tag goes to the next untagged one, wrapping', () => {
		const { record } = setup([card('a'), card('b', { assetTag: 'x' }), card('c')], {
			marked: 'c',
		});
		record.cards[2]!.form.fields.assetTag.value = '000-003';
		tagLanded(record, 'c');
		expect(markedCardId(record)).toBe('c');
		expect(tagCardId(record)).toBe('a');
		record.cards[0]!.form.fields.assetTag.value = '000-001';
		tagLanded(record, 'a');
		expect(tagCardId(record)).toBe('a');
	});

	it('never marks a card that is already added; null only when no card can take a scan', () => {
		const added = (id: string) => {
			const c = card(id);
			c.submit = { item: { id: 'i', name: 'x', assetId: null }, photosLeft: [], photoTotal: 0 };
			return c;
		};
		expect(markedCardId(setup([added('a'), card('b')], { marked: 'a' }).record)).toBe('b');
		expect(markedCardId(setup([added('a')]).record)).toBeNull();
		expect(markedCardId(setup([]).record)).toBeNull();
	});
});

describe('ReviewScan', () => {
	it('a spare tag sets the marked card number, says so with Undo, and keeps the mark', async () => {
		const { scan, record, notes } = setup([card('a'), card('b')]);
		expect(await scan.onCode(asset('000-044'))).toBe(true);
		expect(tagOf(record.cards[0]!)).toBe('000-044');
		expect(record.cards[0]!.form.fields.assetTag.source).toBe('scan');
		expect(markedCardId(record)).toBe('a');
		expect(notes.map((n) => n.message)).toEqual(['Tag 000-044 set on card 1']);
	});

	it('a barcode right after a tag goes to the tagged card; the next tag moves on', async () => {
		const { scan, record, warns } = setup([card('a'), card('b'), card('c')]);
		await scan.onCode(asset('000-044'));
		await scan.onCode(gtin('4006381333931'));
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('4006381333931');
		expect(record.cards[1]!.form.fields.barcode!.value).toBe('');
		// The same tag read twice stays a quiet yes.
		expect(await scan.onCode(asset('000-044'))).toBe(true);
		expect(tagOf(record.cards[1]!)).toBe('');
		expect(await scan.onCode(asset('000-045'))).toBe(true);
		expect(record.cards.map(tagOf)).toEqual(['000-044', '000-045', '']);
		await scan.onCode(gtin('5449000000996'));
		expect(record.cards[1]!.form.fields.barcode!.value).toBe('5449000000996');
		expect(warns).toEqual([]);
		expect(scan.notice).toBeNull();
	});

	it("the tag's Undo takes only the tag: a barcode scanned since stays, the card is marked", async () => {
		const { scan, record, notes } = setup([card('a'), card('b')]);
		await scan.onCode(asset('000-044'));
		await scan.onCode(gtin('4006381333931'));
		notes[0]!.undo!();
		expect(tagOf(record.cards[0]!)).toBe('');
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('4006381333931');
		await scan.onCode(asset('000-045'));
		expect(record.cards.map(tagOf)).toEqual(['000-045', '']);
	});

	it('a spare tag on a marked, tagged card changes nothing and says why', async () => {
		const { scan, record, notes, warns } = setup([card('a'), card('b', { assetTag: '000-001' })]);
		markCard(record, 'b');
		expect(await scan.onCode(asset('000-045'))).toBe(false);
		expect(record.cards.map(tagOf)).toEqual(['', '000-001']);
		expect(warns).toEqual(['Card 2 already has a tag: open the card to change it']);
		expect(notes).toEqual([]);
	});

	it('the marked card scanning its own tag again is a quiet yes', async () => {
		const { scan, warns } = setup([card('a', { assetTag: '000-001' })]);
		const show = vi.spyOn(cameraResult, 'show');
		expect(await scan.onCode(asset('000-001'))).toBe(true);
		expect(warns).toEqual([]);
		expect(show).toHaveBeenCalledWith({ tone: 'ok', text: 'Tag 000-001 set on card 1' });
		show.mockRestore();
	});

	it('with every card tagged, a barcode and a location code land on the marked card', async () => {
		const { scan, record, warns } = setup([
			card('a', { assetTag: '000-001' }),
			card('b', { assetTag: '000-002' }),
		]);
		expect(await scan.onCode(gtin('4006381333931'))).toBe(true);
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('4006381333931');
		markCard(record, 'b');
		expect(await scan.onCode(loc('L2'))).toBe(true);
		expect(record.cards[1]!.form.location).toMatchObject({ id: 'L2' });
		expect(warns).toEqual([]);
	});

	it('Move here does not replace the tag of a tagged marked card', async () => {
		const { scan, record, warns } = setup([
			card('a', { assetTag: '000-010' }),
			card('b', { assetTag: '000-011' }),
		]);
		markCard(record, 'b');
		await scan.onCode(asset('000-010'));
		scan.moveHere();
		expect(record.cards.map(tagOf)).toEqual(['000-010', '000-011']);
		expect(warns[0]).toBe('Card 2 already has a tag: open the card to change it');
	});

	it('refuses zone numbers and numbers at or above the Next tag number', async () => {
		const { scan, record, warns } = setup([card('a')]);
		expect(await scan.onCode(asset('999-001'))).toBe(false);
		expect(await scan.onCode(asset('000-100'))).toBe(false);
		expect(tagOf(record.cards[0]!)).toBe('');
		expect(warns).toEqual([]);
		expect(scan.notice).toMatchObject({ kind: 'refused', targetId: 'a' });
	});

	it('a tag held by an item is blocked; Move tag here records who loses it', async () => {
		const { scan, record, warns } = setup([card('a')], { holders: held });
		expect(await scan.onCode(asset('000-010'))).toBe(false);
		expect(warns).toEqual([]);
		expect(tagOf(record.cards[0]!)).toBe('');
		scan.moveTagHere();
		expect(tagOf(record.cards[0]!)).toBe('000-010');
		expect(record.cards[0]!.form.moveFrom).toEqual({ id: 'i1', name: 'Drill', isLocation: false });
	});

	it('a tag held by another card offers Move here, within the list', async () => {
		const { scan, record, notes, warns } = setup([card('a', { assetTag: '000-010' }), card('b')]);
		record.marks.card = 'b';
		expect(await scan.onCode(asset('000-010'))).toBe(false);
		expect(warns).toEqual([]);
		scan.moveHere();
		expect(tagOf(record.cards[0]!)).toBe('');
		expect(tagOf(record.cards[1]!)).toBe('000-010');
		expect(notes[0]!.message).toBe('000-010 moved from card 1 to card 2');
		notes[0]!.undo!();
		expect(tagOf(record.cards[0]!)).toBe('000-010');
		expect(tagOf(record.cards[1]!)).toBe('');
	});

	it('a location code sets the marked card location with Undo', async () => {
		const { scan, record, notes } = setup([card('a'), card('b')], { marked: 'b' });
		expect(await scan.onCode(loc('L2'))).toBe(true);
		expect(record.cards[1]!.form.location).toMatchObject({ id: 'L2', path: 'Shed' });
		expect(record.cards[0]!.form.location).toBeNull();
		notes[0]!.undo!();
		expect(record.cards[1]!.form.location).toBeNull();
	});

	it('a product barcode is stored at once and the lookup fills only empty fields', async () => {
		const { scan, record, looked } = setup([card('a', { name: 'My own name' })]);
		expect(await scan.onCode(gtin('4006381333931'))).toBe(true);
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('4006381333931');
		await new Promise((r) => setTimeout(r));
		expect(looked).toEqual(['4006381333931']);
		const fields = record.cards[0]!.form.fields;
		expect(fields.name.value).toBe('My own name');
		expect(fields.manufacturer.value).toBe('Acme');
	});

	it('without the camera a first barcode is confirmed by a toast with Undo, as in Capture', async () => {
		const { scan, record, notes } = setup([card('a')]);
		await scan.onCode(gtin('4006381333931'));
		expect(notes.map((n) => n.message)).toEqual(['Card 1 product barcode: 4006381333931']);
		notes[0]!.undo!();
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('');
	});

	it('a tag on a tile that waits on Review is blocked; Move here takes it off the tile', async () => {
		const { scan, record, notes, warns } = setup([card('a')]);
		record.tiles = [{ ...newTile('t1', 'p'), number: '000-010' }];
		expect(await scan.onCode(asset('000-010'))).toBe(false);
		expect(warns).toEqual([]);
		scan.moveHere();
		expect(tagOf(record.cards[0]!)).toBe('000-010');
		expect(record.tiles[0]!.number).toBeNull();
		expect(notes[0]!.message).toBe('000-010 moved from tile 1 to card 1');
		notes[0]!.undo!();
		expect(tagOf(record.cards[0]!)).toBe('');
		expect(record.tiles[0]!.number).toBe('000-010');
	});

	it('takes no tag off a card that is being added', async () => {
		const { scan, record, warns } = setup([card('a', { assetTag: '000-010' }), card('b')], {
			busy: 'a',
		});
		await scan.onCode(asset('000-010'));
		scan.moveHere();
		expect(record.cards.map(tagOf)).toEqual(['000-010', '']);
		expect(warns).toEqual(['Card 1 is being added']);
	});

	it('a barcode rescan replaces with Undo and drops a lookup still running', async () => {
		const { scan, record, notes } = setup([card('a')]);
		await scan.onCode(gtin('4006381333931'));
		await new Promise((r) => setTimeout(r));
		await scan.onCode(gtin('5449000000996'));
		expect(notes[1]!.message).toBe('Card 1 product barcode: 4006381333931 → 5449000000996');
		notes[1]!.undo!();
		await new Promise((r) => setTimeout(r));
		expect(record.cards[0]!.form.fields.barcode!.value).toBe('4006381333931');
	});

	it.each([
		['open already', [true]],
		['opened while the code was looked up', [false, true]],
	])('with a duplicate sheet or checklist %s a scan changes nothing', async (_name, answers) => {
		const asking = () => (answers.length > 1 ? answers.shift()! : answers[0]);
		const { scan, record, warns } = setup([card('a')], { asking });
		const before = structuredClone(record);
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(warns).toEqual(['Answer this first']);
		expect(record).toEqual(before);
		expect(scan.notice).toBeNull();
	});

	it('warns when the list has no cards', async () => {
		const { scan, warns } = setup([]);
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(warns).toEqual(['Nothing to scan onto: the list has no cards']);
	});
});

describe('what Review says in the open camera', () => {
	const said = () => cameraResult.current;
	const answered = () => new Promise((r) => setTimeout(r));
	beforeEach(() => cameraResult.open());
	afterEach(() => cameraResult.close());

	it('a tag and a location name the card they went on', async () => {
		const { scan } = setup([card('a'), card('b')]);
		await scan.onCode(asset('000-044'));
		expect(said()).toMatchObject({ tone: 'ok', text: 'Tag 000-044 set on card 1' });
		await scan.onCode(loc('L2'));
		expect(said()).toMatchObject({ tone: 'ok', text: 'Location of card 1: Shed' });
		await scan.onCode(loc('L2'));
		expect(said()).toMatchObject({ tone: 'ok', text: 'Location of card 1: Shed' });
	});

	it('a barcode: looking up, then the product', async () => {
		const { scan } = setup([card('a')]);
		await scan.onCode(gtin('4006381333931'));
		expect(said()).toMatchObject({ tone: 'wait', text: 'Looking up 4006381333931…' });
		await answered();
		expect(said()).toMatchObject({ tone: 'ok', text: 'Hinge found' });
		await scan.onCode(gtin('4006381333931'));
		expect(said()).toMatchObject({ text: 'Barcode 4006381333931 set on card 1' });
	});

	it('a barcode of an item already owned says so, and the lookup still fills the card', async () => {
		const { scan, record } = setup([card('a')], { owned: async () => 'Bosch drill' });
		await scan.onCode(gtin('4006381333931'));
		await vi.waitFor(() =>
			expect(said()).toMatchObject({
				tone: 'info',
				text: 'You may already have this: Bosch drill',
			})
		);
		expect(record.cards[0].form.fields.name.value).toBe('Hinge');
	});

	it('a failing check for owned items leaves what the lookup said', async () => {
		const { scan } = setup([card('a')], { owned: () => Promise.reject(new Error('offline')) });
		await scan.onCode(gtin('4006381333931'));
		await vi.waitFor(() => expect(said()).toMatchObject({ text: 'Hinge found' }));
	});

	it('a lookup that answers late leaves the result of a newer scan', async () => {
		const { scan, record } = setup([card('a')]);
		await scan.onCode(gtin('4006381333931'));
		cameraResult.start({ tone: 'ok', text: 'Newer' });
		await answered();
		expect(record.cards[0]!.form.fields.manufacturer.value).toBe('Acme');
		expect(said()).toMatchObject({ text: 'Newer' });
	});

	it('a lookup dropped by Undo does not keep saying Looking up', async () => {
		let answer = () => {};
		const { scan, notes } = setup([card('a', { barcode: '4006381333931' })], {
			answer: new Promise((done) => (answer = done)),
		});
		await scan.onCode(gtin('5449000000996'));
		notes[0]!.undo!();
		answer();
		await answered();
		expect(said()).toMatchObject({
			tone: 'info',
			text: 'Barcode 5449000000996 was taken off again',
		});
	});
});
