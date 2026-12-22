import { describe, expect, it, vi } from 'vitest';
import type { ScanResult } from '$lib/scan/camera/cameraResult.svelte';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';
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
		holders?: unknown[];
		camera?: boolean;
	} = {}
) {
	const tiles = opts.tiles ?? [tile('t1'), tile('t2')];
	const record = {
		location: 'L1',
		tiles,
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

	it('a rescan replaces with a toast old to new, and Undo brings the old back', async () => {
		const { scan, record, notes } = setup();
		await scan.onCode(asset('000-044'));
		await scan.onCode(asset('000-045'));
		expect(record.tiles[1].number).toBe('000-045');
		expect(notes[0].message).toBe('Tile 2 tag: 000-044 → 000-045');
		notes[0].undo!();
		expect(record.tiles[1].number).toBe('000-044');
	});

	it('a tag held by an item is blocked with a notice and writes nothing', async () => {
		const { scan, record } = setup({ holders: held });
		expect(await scan.onCode(asset('000-044'))).toBe(false);
		expect(record.tiles[1].number).toBeNull();
		expect(scan.notice).toMatchObject({ kind: 'held', holder: { name: 'Drill' } });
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
		expect(scan.notice).toMatchObject({ kind: 'heldInSession', position: 1 });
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
		expect(scan.notice).toEqual({ kind: 'refused', message: 'No tag 000-100 has been printed' });
		expect(warns).toEqual(['No tag 000-100 has been printed']);
		expect(record.tiles[1].number).toBeNull();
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
