import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';
import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';

const mocks = vi.hoisted(() => ({ items: vi.fn(), lookup: vi.fn() }));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: mocks.items, lookup: mocks.lookup } }));

import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddScan, QUICK_ADD_HANDLES } from './quickAddScan.svelte';

const EAN_A = '4006381333931';
const EAN_B = '5901234123457';
const hit = (code: string, title: string, brand: string, model: string): BarcodeLookup => ({
	code,
	status: 'hit',
	product: { title, brand, image_url: null, category: null, model, description: null },
	cached: false,
	looked_up_at: '2026-12-21T10:00:00Z',
});

const PATHS: Record<string, string> = { garage: 'Garage', shelf: 'Garage › Shelf A' };

function setup() {
	const form = new QuickAddForm();
	const notes: { message: string; undo?: () => void }[] = [];
	const barcode = new QuickAddBarcode(form, vi.fn(), (message, undo) =>
		notes.push({ message, undo })
	);
	const lookups = { get: vi.fn(), holdersOf: vi.fn() };
	const assetTag = new QuickAddAssetTag(form, {
		holdersOf: (id) => lookups.holdersOf(id),
		nextTag: async () => 2000,
		notify: (message, undo) => notes.push({ message, undo }),
	});
	const show = vi.fn(() => null);
	const scan = new QuickAddScan(form, barcode, {
		assetTag,
		lookups,
		pathOf: (id) => PATHS[id],
		notify: (message, undo) => notes.push({ message, undo }),
		show,
	});
	const take = async (code: ScannedCode) => scan.apply(await scan.classify(code));
	const send = (text: string) =>
		take(
			text.startsWith('@')
				? { kind: 'location', locationId: text.slice(1) }
				: parseScannedCode(text)
		);
	return { form, barcode, take, assetTag, notes, lookups, send, show };
}

/** Let the un-awaited lookup finish. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
	mocks.items.mockReset().mockResolvedValue({ code: EAN_A, items: [] });
	mocks.lookup.mockReset();
});

describe('QuickAddScan: what the task handles', () => {
	it('takes asset, location, entity and barcode codes', () => {
		expect([...QUICK_ADD_HANDLES].sort()).toEqual(['asset', 'barcode', 'entity', 'location']);
	});
});

describe('QuickAddScan: a location code', () => {
	it('sets Location with the Scan chip and says nothing when it was empty', async () => {
		const { form, notes, send } = setup();
		expect(await send('@garage')).toBe(true);
		expect(form.location).toEqual({ id: 'garage', path: 'Garage', source: 'scan' });
		expect(notes).toEqual([]);
	});

	it('a second location replaces it with an old to new toast, and Undo puts the old one back', async () => {
		const { form, notes, send } = setup();
		form.setLocation({ id: 'garage', path: 'Garage' }, 'lastUsed');
		await send('@shelf');
		expect(form.location).toEqual({ id: 'shelf', path: 'Garage › Shelf A', source: 'scan' });
		expect(notes[0].message).toBe('Location: Garage → Garage › Shelf A');
		notes[0].undo?.();
		expect(form.location).toEqual({ id: 'garage', path: 'Garage', source: 'lastUsed' });
	});

	it('scanning the location already set changes nothing', async () => {
		const { form, notes, send } = setup();
		await send('@garage');
		expect(await send('@garage')).toBe(true);
		expect(notes).toEqual([]);
		expect(form.location?.source).toBe('scan');
	});

	it('turns down a location Homebox does not have', async () => {
		const { form, send } = setup();
		const outcome = await send('@nowhere');
		expect(outcome).toEqual({ notForTask: expect.stringContaining('not a location') });
		expect(form.location).toBeNull();
	});

	it('turns down an item label with the item named, so the router warns with Open', async () => {
		const { lookups, form, take } = setup();
		lookups.get.mockResolvedValueOnce({
			id: 'i1',
			name: 'Drill',
			isLocation: false,
			archived: false,
			assetId: null,
			thumbnailId: null,
			path: [],
		});
		const outcome = await take({ kind: 'entity', entityId: 'i1', raw: 'x' });
		expect(outcome).toEqual({ notForTask: 'Drill is an item, not a location' });
		expect(form.location).toBeNull();
	});
});

describe('QuickAddScan: a product barcode', () => {
	it('sets Product barcode with the Scan chip and runs match and lookup', async () => {
		mocks.lookup.mockResolvedValue(hit(EAN_A, 'Stabilo Point 88', 'STABILO', '88/57'));
		const { form, notes, send } = setup();
		expect(await send(EAN_A)).toBe(true);
		await settle();
		expect(form.field('barcode')).toMatchObject({ value: EAN_A, source: 'scan' });
		expect(mocks.items).toHaveBeenCalledWith(EAN_A, expect.anything());
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'lookup' });
		expect(notes).toEqual([]);
	});

	it('a rescan replaces only lookup-filled values you did not touch, and toasts old to new', async () => {
		mocks.lookup
			.mockResolvedValueOnce(hit(EAN_A, 'Stabilo Point 88', 'STABILO', '88/57'))
			.mockResolvedValueOnce(hit(EAN_B, 'Edding 3000', 'edding', '3000'));
		const { form, notes, send } = setup();
		await send(EAN_A);
		await settle();
		// The person edits the name and types a pill-worthy difference elsewhere.
		form.type('name', 'My marker');
		await send(EAN_B);
		await settle();
		expect(form.field('barcode')).toMatchObject({ value: EAN_B, source: 'scan' });
		expect(form.field('name').value).toBe('My marker'); // touched: kept
		expect(form.field('name').pills).toEqual([{ source: 'lookup', value: 'Edding 3000' }]);
		expect(form.field('manufacturer')).toMatchObject({ value: 'edding', source: 'lookup' });
		expect(form.field('model')).toMatchObject({ value: '3000', source: 'lookup' });
		expect(notes.map((n) => n.message)).toEqual([`Product barcode: ${EAN_A} → ${EAN_B}`]);
	});

	it('Undo of a rescan puts the earlier barcode, lookup and values back', async () => {
		mocks.lookup
			.mockResolvedValueOnce(hit(EAN_A, 'Stabilo Point 88', 'STABILO', '88/57'))
			.mockResolvedValueOnce(hit(EAN_B, 'Edding 3000', 'edding', '3000'));
		const { form, notes, send } = setup();
		await send(EAN_A);
		await settle();
		await send(EAN_B);
		await settle();
		notes[0].undo?.();
		expect(form.field('barcode').value).toBe(EAN_A);
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'lookup' });
		expect(form.lookup?.code).toBe(EAN_A);
	});

	it('Undo while the new lookup is still running drops its answer', async () => {
		let answer: (l: BarcodeLookup) => void = () => {};
		mocks.lookup
			.mockResolvedValueOnce(hit(EAN_A, 'Stabilo Point 88', 'STABILO', '88/57'))
			.mockReturnValueOnce(new Promise((r) => (answer = r)));
		const { form, notes, send } = setup();
		await send(EAN_A);
		await settle();
		await send(EAN_B);
		notes[0].undo?.();
		answer(hit(EAN_B, 'Edding 3000', 'edding', '3000'));
		await settle();
		expect(form.field('name').value).toBe('Stabilo Point 88');
		expect(form.lookup?.code).toBe(EAN_A);
	});

	it('scanning the same barcode again does nothing', async () => {
		mocks.lookup.mockResolvedValue(hit(EAN_A, 'Stabilo Point 88', 'STABILO', '88/57'));
		const { notes, send } = setup();
		await send(EAN_A);
		await settle();
		expect(await send(EAN_A)).toBe(true);
		await settle();
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
		expect(notes).toEqual([]);
	});
});

describe('QuickAddScan: an asset ID held by a location', () => {
	it('sets Location with the Scan chip, like a location code', async () => {
		const { form, lookups, assetTag, send } = setup();
		lookups.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [{ id: 'garage', name: 'Garage', isLocation: true }],
		});
		expect(await send('001-044')).toBe(true);
		expect(form.location).toEqual({ id: 'garage', path: 'Garage', source: 'scan' });
		expect(form.field('assetTag').value).toBe('');
		expect(assetTag.notice).toBeNull();
	});

	it('an asset ID held by an item still gets the held block', async () => {
		const { form, lookups, assetTag, send } = setup();
		lookups.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [{ id: 'i1', name: 'Drill', isLocation: false }],
		});
		await send('001-044');
		expect(form.location).toBeNull();
		expect(assetTag.notice?.kind).toBe('held');
	});
});

describe('QuickAddScan: an asset tag', () => {
	it('a spare tag sets Asset tag with the Scan chip', async () => {
		const { form, lookups, send } = setup();
		lookups.holdersOf.mockResolvedValue({ assetId: '001-044', holders: [] });
		expect(await send('001-044')).toBe(true);
		expect(form.field('assetTag')).toMatchObject({ value: '001-044', source: 'scan' });
	});

	it('a held tag is a failed scan that leaves the field alone and raises the block', async () => {
		const { form, lookups, assetTag, send } = setup();
		lookups.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [{ id: 'i1', name: 'Drill', isLocation: false }],
		});
		expect(await send('001-044')).toBe(false);
		expect(form.field('assetTag').value).toBe('');
		expect(assetTag.notice?.kind).toBe('held');
		expect(form.location).toBeNull();
	});

	it("offers Open for the holder on the camera's card", async () => {
		const { lookups, send, show } = setup();
		lookups.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [{ id: 'i1', name: 'Drill', isLocation: false }],
		});
		await send('001-044');
		expect(show).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: expect.objectContaining({ label: 'Open' }) })
		);
	});
});
