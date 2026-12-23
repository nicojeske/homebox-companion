import { describe, expect, it, vi } from 'vitest';
import {
	newSessionRecord,
	type ShelfCardRecord,
	type ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { BulkPrintTagsService, MAX_ITEMS } from '$lib/workflows/bulkPrintTags.svelte';
import {
	TagPrintError,
	pairUp,
	type TagPair,
	type TagPrintRun,
} from '$lib/workflows/tagPrint.svelte';
import { leaveOut } from './leftOut';
import { printTargets, setCardNumber, untaggedCards } from './printN';

const card = (id: string, tag = ''): ShelfCardRecord =>
	({
		id,
		tileId: 't',
		photoIds: [],
		form: {
			fields: {
				name: { value: `Item ${id}`, source: null, pills: [] },
				assetTag: { value: tag, source: null, pills: [] },
			},
		},
	}) as unknown as ShelfCardRecord;

function setup(count: number, failRow: number | null = null) {
	const record: ShelfSessionRecord = newSessionRecord('loc', 'review', 0);
	record.cards = Array.from({ length: count }, (_, i) => card(`c${i + 1}`));
	let next = 281;
	const homebox = vi.fn();
	const sent: TagPair[][] = [];
	let failed = failRow === null;
	const service = new BulkPrintTagsService({
		tagPrint: {
			lastPrint: null,
			rememberLastPrint: () => {},
			print: async (pairs, options) => {
				const resolved = [...(await pairs)];
				for (let row = options?.fromRow ?? 0; row < resolved.length; row++) {
					if (!failed && row === failRow) {
						failed = true;
						throw new TagPrintError('boom', 'prepare', [...resolved], row);
					}
					options?.onRowPrinted?.(row);
				}
				sent.push(resolved);
				return { pairs: resolved, printerName: 'p' } as TagPrintRun;
			},
		},
		settings: {
			reserve: async (n) => Array.from({ length: n }, () => next++),
			printDisabledReason: null,
			loaded: true,
			loadFailed: false,
			load: async () => {},
		},
		writeAssetId: (id, assetId) => {
			setCardNumber(record, id, assetId);
			return Promise.resolve();
		},
		afterWrites: homebox,
	});
	return { record, service, homebox, sent };
}
const numbers = (r: ShelfSessionRecord) => r.cards.map((c) => c.form.fields.assetTag.value);

describe('Print n', () => {
	it('prints five untagged cards in three rows, the sixth tag a spare, numbers on the cards', async () => {
		const { record, service, sent } = setup(5);
		await service.start(printTargets(record));
		expect(sent[0]).toEqual([
			[281, 282],
			[283, 284],
			[285, 286],
		]);
		expect(numbers(record)).toEqual(['000-281', '000-282', '000-283', '000-284', '000-285']);
		expect(record.cards[0].form.fields.assetTag.source).toBe('printed');
		expect(service.run?.entries?.at(-1)).toMatchObject({ spare: true, number: 286 });
	});

	it('numbers only the untagged cards, in list order, never an added one', () => {
		const { record } = setup(4);
		record.cards[1].form.fields.assetTag.value = '001-005';
		record.cards[2].submit = { item: { id: 'i', name: 'x', assetId: null } };
		expect(untaggedCards(record).map((c) => c.id)).toEqual(['c1', 'c4']);
		expect(printTargets(record).map((t) => t.id)).toEqual(['c1', 'c4']);
	});

	it('writes nothing to Homebox and leaves unsent rows untagged after Stop here', async () => {
		const { record, service, homebox } = setup(4, 1);
		await service.start(printTargets(record));
		expect(service.run?.phase).toBe('failed');
		expect(numbers(record)).toEqual(['000-281', '000-282', '', '']);
		service.stopHere();
		expect(numbers(record)).toEqual(['000-281', '000-282', '', '']);
		expect(homebox).toHaveBeenCalled();
	});

	it('Resume prints the failed row with the same numbers', async () => {
		const { record, service } = setup(4, 1);
		await service.start(printTargets(record));
		await service.resume();
		expect(service.run?.phase).toBe('done');
		expect(numbers(record)).toEqual(['000-281', '000-282', '000-283', '000-284']);
	});

	it('refuses past the 100-tag cap', async () => {
		const { record, service, sent } = setup(MAX_ITEMS + 1);
		await service.start(printTargets(record));
		expect(service.refusal?.message).toMatch(/100/);
		expect(sent).toEqual([]);
		expect(numbers(record).every((n) => n === '')).toBe(true);
	});

	it('a card left out after printing keeps nothing for Submit all; its number is a spare', async () => {
		const { record, service } = setup(2);
		await service.start(printTargets(record));
		leaveOut(record, 'c2');
		expect(untaggedCards(record)).toEqual([]);
		expect(record.cards.map((c) => c.id)).toEqual(['c1']);
		expect(setCardNumber(record, 'c2', '001-999')).toBe(false);
	});

	it('pairUp pairs as the runner prints', () => {
		expect(pairUp([1, 2, 3, 4])).toEqual([
			[1, 2],
			[3, 4],
		]);
	});
});
