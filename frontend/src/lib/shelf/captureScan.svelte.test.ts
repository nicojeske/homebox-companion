import { describe, expect, it, vi } from 'vitest';
import { cameraResult, type ScanResult } from '$lib/scan/camera/cameraResult.svelte';
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';
import { tileTag } from './numbers';
import { CaptureScan } from './captureScan.svelte';

function tile(id: string, over: Record<string, unknown> = {}) {
	return {
		id,
		photoIds: [`p-${id}`],
		kind: 'one' as const,
		number: null,
		barcode: null,
		analysed: false,
		...over,
	};
}

function setup(
	opts: {
		tiles?: ReturnType<typeof tile>[];
		marked?: string | null;
		cards?: ShelfCardRecord[];
		leftOut?: unknown[];
		holders?: unknown[];
		camera?: boolean;
	} = {}
) {
	const tiles = opts.tiles ?? [tile('t1'), tile('t2')];
	const record = {
		location: 'L1',
		tiles,
		cards: opts.cards ?? [],
		leftOut: opts.leftOut ?? [],
		marks: { tile: opts.marked === undefined ? 't2' : opts.marked, card: null },
	} as unknown as ShelfSessionRecord;
	const notes: { message: string; undo?: () => void }[] = [];
	const warns: string[] = [];
	const shown: ScanResult[] = [];
	let location = 'L1';
	const scan = new CaptureScan({
		lookups: {
			get: async () => {
				throw new Error('none');
			},
			holdersOf: async (assetId) => ({ assetId, holders: (opts.holders ?? []) as never[] }),
			nextTag: async () => 100,
		},
		record: () => record,
		update: (change) => change(record),
		setLocation: async (id) => {
			location = id;
			record.location = id;
		},
		location: () => location,
		pathOf: (id) => ({ L1: 'Garage', L2: 'Shed' })[id],
		notify: (message, undo) => notes.push({ message, undo }),
		warn: (m) => warns.push(m),
		show: (result) => {
			if (!opts.camera) return null;
			shown.push(result);
			return () => {};
		},
	});
	return { scan, record, notes, warns, shown };
}
function card(id: string, tileId: string, number = ''): ShelfCardRecord {
	const fields = { assetTag: { value: number, source: number ? 'scan' : null, pills: [] } };
	return { id, tileId, photoIds: [], form: { fields, moveFrom: null } } as never;
}
const tagOf = (c: ShelfCardRecord) => c.form.fields.assetTag.value;
const asset = (assetId: string) => ({ kind: 'asset', assetId }) as ScannedCode;
const held = [{ id: 'i1', name: 'Drill', isLocation: false }];

describe('CaptureScan', () => {
	it('a spare tag sets the marked tile number', async () => {
		const { scan, record, notes } = setup();
		expect(await scan.onCode(asset('000-044'))).toBe(true);
		expect(record.tiles[1].number).toBe('000-044');
		expect(record.tiles[0].number).toBeNull();
		expect(notes).toEqual([]);
	});

	it('never replaces a tag by scan: it says which tile has which', async () => {
		const { scan, record, notes, warns } = setup();
		await scan.onCode(asset('000-044'));
		expect(await scan.onCode(asset('000-045'))).toBe(false);
		expect(record.tiles[1].number).toBe('000-044');
		expect(warns).toEqual(['Tile 2 already has 000-044']);
		expect(notes).toEqual([]);
		// The same tag again is no replacement.
		expect(await scan.onCode(asset('000-044'))).toBe(true);
	});

	it('a several-things tile takes no tag or barcode, and no earlier tile gets them', async () => {
		const { scan, record, warns } = setup({
			tiles: [tile('t1'), tile('t2', { kind: 'several' })],
		});
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(await scan.onCode({ kind: 'barcode', gtin: '111' } as ScannedCode)).toBe(false);
		expect(warns).toEqual([
			'Tile 2 takes no tag: it holds several things',
			'Tile 2 takes no product barcode',
		]);
		expect(record.tiles[0]).toMatchObject({ number: null, barcode: null });
	});

	it('a tag held by an item is blocked with a notice and writes nothing', async () => {
		const { scan, record } = setup({ holders: held });
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(record.tiles[1].number).toBeNull();
		expect(scan.notice).toMatchObject({ kind: 'held', holder: { name: 'Drill' } });
	});

	it("the open camera's card offers Open on the item that holds the tag (#213 A24)", async () => {
		cameraResult.open();
		const { scan } = setup({ holders: held });
		await scan.onCode(asset('000-044'));
		expect(cameraResult.current).toMatchObject({
			tone: 'fail',
			text: 'Already on Drill',
			action: { label: 'Open' },
		});
		cameraResult.close();
	});

	it('Move tag here sets the number and records where it moves from', async () => {
		const { scan, record } = setup({ holders: held });
		await scan.onCode(asset('000-044'));
		scan.moveTagHere();
		expect(record.tiles[1].number).toBe('000-044');
		expect(record.tiles[1].moveFrom).toEqual({ id: 'i1', name: 'Drill', isLocation: false });
		expect(scan.notice).toBeNull();
	});

	it('a tag held by another tile offers Move here and moves it', async () => {
		const { scan, record, notes } = setup({
			tiles: [tile('t1', { number: '000-044' }), tile('t2')],
		});
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(scan.notice).toMatchObject({ kind: 'heldInSession', place: 'tile 1' });
		scan.moveHere();
		expect(record.tiles[0].number).toBeNull();
		expect(record.tiles[1].number).toBe('000-044');
		notes[0].undo!();
		expect(record.tiles[0].number).toBe('000-044');
		expect(record.tiles[1].number).toBeNull();
	});

	it('a refused tag uses the refusal wording and changes nothing', async () => {
		const { scan, record, warns } = setup();
		expect(await scan.onCode(asset('000-100'))).toBe(false);
		expect(scan.notice).toEqual({
			kind: 'refused',
			assetId: '000-100',
			message: 'No tag 000-100 has been printed',
			targetId: 't2',
		});
		// Said once: the notice, no toast beside it.
		expect(warns).toEqual([]);
		expect(record.tiles[1].number).toBeNull();
	});

	it('a notice goes with its tile: another mark, step or session hides it', async () => {
		const { scan, record } = setup({ holders: held });
		record.step = 'capture';
		await scan.onCode(asset('000-044'));
		record.marks.tile = 't1';
		expect(scan.notice).toBeNull();
		scan.moveTagHere();
		expect(record.tiles.map((t) => t.number)).toEqual([null, null]);
		record.marks.tile = 't2';
		record.step = 'review';
		expect(scan.notice).toBeNull();
	});

	it('a product barcode is stored on the marked tile; a rescan replaces with Undo', async () => {
		const { scan, record, notes } = setup();
		await scan.onCode({ kind: 'barcode', gtin: '111' } as ScannedCode);
		expect(record.tiles[1].barcode).toBe('111');
		await scan.onCode({ kind: 'barcode', gtin: '222' } as ScannedCode);
		expect(notes.map((n) => n.message)).toEqual([
			'Tile 2 product barcode: 111',
			'Tile 2 product barcode: 111 → 222',
		]);
		notes[1].undo!();
		expect(record.tiles[1].barcode).toBe('111');
	});

	it('with no marked tile a tag or barcode fails with a toast', async () => {
		const { scan, warns } = setup({ tiles: [], marked: null });
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(warns).toHaveLength(1);
	});

	it('a location code changes the shelf location with Undo', async () => {
		const { scan, record, notes } = setup();
		await scan.onCode({ kind: 'location', locationId: 'L2' } as ScannedCode);
		expect(record.location).toBe('L2');
		expect(notes[0].message).toBe('Location: Garage → Shed');
		notes[0].undo!();
		await vi.waitFor(() => expect(record.location).toBe('L1'));
	});

	it('an unknown location is not for the task', async () => {
		const { scan } = setup();
		expect(await scan.onCode({ kind: 'location', locationId: 'zz' } as ScannedCode)).toEqual({
			notForTask: 'That is not a location in Homebox',
		});
	});
});

describe('a tile that was read', () => {
	const read = { analysed: true };

	it('takes no scan: the newest tile still to be read gets it', async () => {
		const { scan, record } = setup({
			tiles: [tile('t1'), tile('t2', read)],
			cards: [card('c2', 't2')],
		});
		expect(await scan.onCode(asset('000-044'))).toBe(true);
		expect(record.tiles.map((t) => t.number)).toEqual(['000-044', null]);
	});

	it('with every tile read a scan is refused and changes nothing', async () => {
		const { scan, record, warns } = setup({
			tiles: [tile('t2', read)],
			cards: [card('c2', 't2')],
		});
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(await scan.onCode({ kind: 'barcode', gtin: '111' } as ScannedCode)).toBe(false);
		expect(warns).toHaveLength(2);
		expect(record.tiles[0]).toMatchObject({ number: null, barcode: null });
	});

	it('Undo of a replaced barcode leaves a tile read since alone and says so', async () => {
		const { scan, record, notes, warns } = setup();
		await scan.onCode({ kind: 'barcode', gtin: '111' } as ScannedCode);
		await scan.onCode({ kind: 'barcode', gtin: '222' } as ScannedCode);
		record.tiles[1].analysed = true;
		notes[1].undo!();
		expect(record.tiles[1].barcode).toBe('222');
		expect(warns).toEqual(['Tile 2 was read since: change it on its card']);
	});

	it('Undo puts back only the tile it is about', async () => {
		const { scan, record, notes } = setup();
		await scan.onCode({ kind: 'barcode', gtin: '111' } as ScannedCode);
		await scan.onCode({ kind: 'barcode', gtin: '222' } as ScannedCode);
		record.marks.tile = 't1';
		await scan.onCode({ kind: 'barcode', gtin: '333' } as ScannedCode);
		notes[1].undo!();
		expect(record.tiles.map((t) => t.barcode)).toEqual(['333', '111']);
	});
});

describe('a tag a card holds', () => {
	const setupHeld = () =>
		setup({
			tiles: [tile('t1', { analysed: true, number: '000-044' }), tile('t2')],
			cards: [card('c1', 't1', '000-044')],
		});

	it('is blocked in Capture; Move here takes it off the card, Undo gives it back', async () => {
		const { scan, record, notes, warns } = setupHeld();
		record.cards[0].form.moveFrom = { id: 'i1', name: 'Drill', isLocation: false };
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(warns).toEqual([]);
		scan.moveHere();
		expect(tagOf(record.cards[0])).toBe('');
		expect(record.cards[0].form.moveFrom).toBeNull();
		expect(record.tiles.map((t) => tileTag(record, t).number)).toEqual([null, '000-044']);
		expect(record.tiles[1].moveFrom).toMatchObject({ id: 'i1' });
		expect(notes[0].message).toBe('000-044 moved from card 1 to tile 2');
		notes[0].undo!();
		expect(tagOf(record.cards[0])).toBe('000-044');
		expect(record.cards[0].form.moveFrom).toMatchObject({ id: 'i1' });
		expect(record.tiles.map((t) => tileTag(record, t).number)).toEqual(['000-044', null]);
	});

	it('is free again once the card gave it up, though its tile showed it', async () => {
		const { scan, record } = setupHeld();
		record.cards[0].form.fields.assetTag.value = '';
		expect(await scan.onCode(asset('000-044'))).toBe(true);
		expect(record.tiles[1].number).toBe('000-044');
	});

	it('of an "already have it" entry stays there: no Move here', async () => {
		const { scan, record, warns } = setup({
			leftOut: [
				{
					id: 'c1',
					card: card('c1', 't1', '000-044'),
					reason: { kind: 'have', itemId: 'i', itemName: 'Drill', will: '+tag' },
				},
			],
		});
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(warns).toEqual([]);
		expect(scan.notice).toMatchObject({
			place: 'a left out card (it goes on Drill)',
			canMove: false,
		});
		scan.moveHere();
		expect(record.tiles[1].number).toBeNull();
	});

	it('of a card that is an item already is asked of Homebox, like any item', async () => {
		const { scan, record } = setupHeld();
		record.cards[0].submit = { item: { id: 'i', name: 'x', assetId: '000-044' } };
		await scan.onCode(asset('000-044'));
		expect(scan.notice?.kind).not.toBe('heldInSession');
	});
});

describe('what Capture says in the open camera', () => {
	const code = (gtin: string) => ({ kind: 'barcode', gtin }) as ScannedCode;

	it('a tag, a barcode and a location name what they were used for', async () => {
		const { scan, shown } = setup({ camera: true });
		await scan.onCode(asset('000-044'));
		await scan.onCode(code('4006381333931'));
		await scan.onCode({ kind: 'location', locationId: 'L2' } as ScannedCode);
		expect(shown).toEqual([
			{ tone: 'ok', text: 'Tag 000-044 set on tile 2' },
			{ tone: 'ok', text: 'Barcode 4006381333931 set on tile 2' },
			{ tone: 'ok', text: 'Location: Shed' },
		]);
	});

	it('the same barcode or location again still says so', async () => {
		const { scan, shown } = setup({ camera: true });
		await scan.onCode(code('4006381333931'));
		await scan.onCode(code('4006381333931'));
		await scan.onCode({ kind: 'location', locationId: 'L1' } as ScannedCode);
		expect(shown.slice(1)).toEqual([
			{ tone: 'ok', text: 'Barcode 4006381333931 set on tile 2' },
			{ tone: 'ok', text: 'Location: Garage' },
		]);
	});

	it('a first barcode needs no toast beside the card; a replaced one keeps its Undo', async () => {
		const { scan, notes } = setup({ camera: true });
		await scan.onCode(code('4006381333931'));
		expect(notes).toEqual([]);
		await scan.onCode(code('5449000000996'));
		expect(notes).toHaveLength(1);
		expect(notes[0].undo).toBeDefined();
	});

	it('without the camera a first barcode is confirmed by the toast', async () => {
		const { scan, notes } = setup();
		await scan.onCode(code('4006381333931'));
		expect(notes[0].message).toBe('Tile 2 product barcode: 4006381333931');
	});
});
