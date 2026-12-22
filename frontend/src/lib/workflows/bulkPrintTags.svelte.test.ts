import { describe, expect, it, vi } from 'vitest';
import {
	BulkPrintTagsService,
	MAX_ITEMS,
	TOO_MANY_MESSAGE,
	type PrintTarget,
} from './bulkPrintTags.svelte';
import { TagPrintError, type TagPair, type TagPrintOptions } from './tagPrint.svelte';

function item(n: number, assetId: string | null = null): PrintTarget {
	return { id: `i${n}`, name: `Item ${n}`, photoId: null, assetId };
}

/** A fake print pipeline: rows "print" in order; row `failAt` fails on its first attempt. */
function setup(opts: { next?: number; failAt?: number; reason?: string | null } = {}) {
	let next = opts.next ?? 1281;
	const events: string[] = [];
	const reserve = vi.fn(async (count: number) => {
		events.push(`reserve ${count}`);
		const numbers = Array.from({ length: count }, (_, i) => next + i);
		next += count;
		return numbers;
	});
	let failAt = opts.failAt;
	let lastPrint: TagPair[] | null = null;
	const print = vi.fn(
		async (pairs: readonly TagPair[] | Promise<readonly TagPair[]>, o: TagPrintOptions = {}) => {
			const known = [...(await pairs)];
			lastPrint = known;
			for (let row = o.fromRow ?? 0; row < known.length; row++) {
				if (row === failAt) {
					failAt = undefined;
					throw new TagPrintError('Printer is off', 'prepare', known, row);
				}
				events.push(`sent ${row}`);
				o.onRowPrinted?.(row);
			}
			return { pairs: known, printerName: 'P' };
		}
	);
	const rememberLastPrint = vi.fn((p: readonly TagPair[]) => (lastPrint = [...p]));
	const writeAssetId = vi.fn(async (id: string, assetId: string) => {
		events.push(`write ${id} ${assetId}`);
	});
	const service = new BulkPrintTagsService({
		tagPrint: {
			print,
			rememberLastPrint,
			get lastPrint() {
				return lastPrint;
			},
		},
		settings: {
			reserve,
			printDisabledReason: opts.reason ?? null,
			loaded: true,
			loadFailed: false,
			load: async () => {},
		},
		writeAssetId,
		afterWrites: vi.fn(),
	});
	return { service, events, reserve, print, writeAssetId, rememberLastPrint };
}

describe('Print tags on five items, three untagged', () => {
	const items = [item(1, '001-010'), item(2), item(3), item(4, '001-020'), item(5)];

	it('numbers untagged from the next number in list order, reprints tagged, spares the odd tag', async () => {
		const { service, reserve, print } = setup();
		await service.start(items);

		expect(reserve).toHaveBeenCalledWith(4); // three new + one spare, in one reservation
		const pairs = (await print.mock.calls[0][0]) as TagPair[];
		expect(pairs).toEqual([
			[1010, 1281],
			[1282, 1020],
			[1283, 1284],
		]);
		expect(service.run?.phase).toBe('done');
	});

	it('writes each untagged item right after its row is sent, not before', async () => {
		const { service, events } = setup();
		await service.start(items);

		expect(events).toEqual([
			'reserve 4',
			'sent 0',
			'write i2 001-281',
			'sent 1',
			'write i3 001-282',
			'sent 2',
			'write i5 001-283',
		]);
	});

	it('lists every item and the spare in print order', async () => {
		const { service } = setup();
		await service.start(items);

		expect(service.stickingList.map((e) => [e.name, e.number, e.spare])).toEqual([
			['Item 1', 1010, false],
			['Item 2', 1281, false],
			['Item 3', 1282, false],
			['Item 4', 1020, false],
			['Item 5', 1283, false],
			['spare', 1284, true],
		]);
	});

	it('keeps the list until closed', async () => {
		const { service } = setup();
		await service.start(items);
		expect(service.open).toBe(true);
		service.close();
		expect(service.open).toBe(false);
	});
});

describe('counts and reservation', () => {
	it('an even count of untagged items has no spare', async () => {
		const { service, reserve } = setup();
		await service.start([item(1), item(2)]);
		expect(reserve).toHaveBeenCalledWith(2);
	});

	it('reserves nothing when every item is tagged and the count is even', async () => {
		const { service, reserve, print } = setup();
		await service.start([item(1, '001-005'), item(2, '001-006')]);
		expect(reserve).not.toHaveBeenCalled();
		expect(await print.mock.calls[0][0]).toEqual([[1005, 1006]]);
	});

	it('treats an automatic-zone asset id as untagged', async () => {
		const { service, writeAssetId } = setup();
		await service.start([item(1, '999-005'), item(2)]);
		expect(writeAssetId).toHaveBeenCalledTimes(2);
	});

	it('refuses 101 items before reserving, and takes 100', async () => {
		const { service, reserve } = setup();
		await service.start(Array.from({ length: MAX_ITEMS + 1 }, (_, i) => item(i)));
		expect(service.refusal?.message).toBe('Select at most 100 items to print');
		expect(reserve).not.toHaveBeenCalled();
		expect(service.run).toBeNull();

		await service.start(Array.from({ length: MAX_ITEMS }, (_, i) => item(i)));
		expect(reserve).toHaveBeenCalledWith(100);
	});

	it('says so and links to Settings when the Next tag number is not set', async () => {
		const { service, reserve } = setup({
			reason: 'Set the Next tag number in Settings → Printer',
		});
		await service.start([item(1)]);
		expect(service.refusal).toEqual({
			message: 'Set the Next tag number in Settings → Printer',
			settingsLink: true,
		});
		expect(reserve).not.toHaveBeenCalled();
	});
});

describe('a failure mid-run', () => {
	const items = [item(1), item(2), item(3), item(4)];

	it('stops and shows which rows printed', async () => {
		const { service, writeAssetId } = setup({ failAt: 1 });
		await service.start(items);

		expect(service.run?.phase).toBe('failed');
		expect(service.run?.printed).toBe(1);
		expect(service.run?.error).toBe('Printer is off');
		expect(writeAssetId.mock.calls.map((c) => c[0])).toEqual(['i1', 'i2']);
		expect(service.stickingList.map((e) => e.name)).toEqual(['Item 1', 'Item 2']);
	});

	it('Resume prints from the failed row with the same numbers', async () => {
		const { service, print, writeAssetId } = setup({ failAt: 1 });
		await service.start(items);
		await service.resume();

		expect(print.mock.calls[1][0]).toEqual([
			[1281, 1282],
			[1283, 1284],
		]);
		expect(print.mock.calls[1][1]?.fromRow).toBe(1);
		expect(service.run?.phase).toBe('done');
		expect(writeAssetId.mock.calls.map((c) => [c[0], c[1]])).toEqual([
			['i1', '001-281'],
			['i2', '001-282'],
			['i3', '001-283'],
			['i4', '001-284'],
		]);
		expect(service.stickingList).toHaveLength(4);
	});

	it('Stop here leaves the rest untagged, writes nothing more, remembers what printed', async () => {
		const { service, writeAssetId, rememberLastPrint } = setup({ failAt: 1 });
		await service.start(items);
		service.stopHere();

		expect(service.run?.phase).toBe('stopped');
		expect(writeAssetId).toHaveBeenCalledTimes(2);
		expect(rememberLastPrint).toHaveBeenCalledWith([[1281, 1282]]);
		expect(service.stickingList.map((e) => e.name)).toEqual(['Item 1', 'Item 2']);
	});

	it('a failed write does not stop printing and is listed with its reason', async () => {
		const { service, writeAssetId } = setup();
		writeAssetId.mockRejectedValueOnce(new Error('Asset ID is held'));
		await service.start(items);

		expect(service.run?.phase).toBe('done');
		expect(writeAssetId).toHaveBeenCalledTimes(4);
		const failed = service.stickingList.filter((e) => e.writeError);
		expect(failed.map((e) => [e.name, e.writeError])).toEqual([['Item 1', 'Asset ID is held']]);
	});
});

describe('Reprint last', () => {
	it('covers the whole run, spare included', async () => {
		const { service, print } = setup();
		await service.start([item(1), item(2), item(3)]);
		await service.reprintLast();
		expect(print.mock.calls[1][0]).toEqual([
			[1281, 1282],
			[1283, 1284],
		]);
	});
});

describe('Print tags tells the screen which items were printed', () => {
	it('a finished run reports every item as printed', async () => {
		const { service } = setup();
		const onsettled = vi.fn();
		await service.start([item(1), item(2)], onsettled);
		expect(onsettled).toHaveBeenCalledExactlyOnceWith(['i1', 'i2']);
	});

	it('Stop here reports only the rows that were sent', async () => {
		const { service } = setup({ failAt: 1 });
		const onsettled = vi.fn();
		await service.start([item(1), item(2), item(3), item(4)], onsettled);
		expect(onsettled).not.toHaveBeenCalled();
		service.stopHere();
		expect(onsettled).toHaveBeenCalledExactlyOnceWith(['i1', 'i2']);
	});

	it('Resume that finishes reports once, with every item', async () => {
		const { service } = setup({ failAt: 1 });
		const onsettled = vi.fn();
		await service.start([item(1), item(2), item(3), item(4)], onsettled);
		await service.resume();
		expect(onsettled).toHaveBeenCalledExactlyOnceWith(['i1', 'i2', 'i3', 'i4']);
	});

	it('a spare tag is not an item', async () => {
		const { service } = setup();
		const onsettled = vi.fn();
		await service.start([item(1)], onsettled);
		expect(onsettled).toHaveBeenCalledExactlyOnceWith(['i1']);
	});
});

describe('Print tags starts before the items are re-read', () => {
	it('asks the printer at once, then counts and reserves from the items as they are now', async () => {
		const { service, print, reserve } = setup();
		let release!: (targets: PrintTarget[]) => void;
		const targets = new Promise<PrintTarget[]>((r) => (release = r));
		const started = service.start(() => targets, undefined, 2);
		expect(print).toHaveBeenCalledOnce();
		expect(reserve).not.toHaveBeenCalled();
		// item 1 was tagged since it was ticked: it reprints its own number
		release([item(1, '001-040'), item(2)]);
		await started;
		expect(reserve).toHaveBeenCalledWith(1);
		const pairs = (await print.mock.calls[0][0]) as TagPair[];
		expect(pairs).toEqual([[1040, 1281]]);
	});

	it('refuses more than 100 by the count, without waiting for the reads', async () => {
		const { service, print } = setup();
		const read = vi.fn(async () => []);
		await service.start(read, undefined, 101);
		expect(service.refusal?.message).toBe(TOO_MANY_MESSAGE);
		expect(read).not.toHaveBeenCalled();
		expect(print).not.toHaveBeenCalled();
	});
});

describe('Print tags before the printer settings are loaded', () => {
	/** The settings as they are after a direct open: nothing read yet. */
	function unloaded() {
		const settings = {
			loaded: false,
			loadFailed: false,
			printDisabledReason: 'Loading the printer settings…' as string | null,
			load: vi.fn(async () => {}),
			reserve: vi.fn(async (n: number) => Array.from({ length: n }, (_, i) => 1281 + i)),
		};
		const print = vi.fn(
			async (pairs: readonly TagPair[] | Promise<readonly TagPair[]>, o?: TagPrintOptions) => {
				const known = [...(await pairs)];
				known.forEach((_, row) => o?.onRowPrinted?.(row));
				return { pairs: known, printerName: 'P' };
			}
		);
		const service = new BulkPrintTagsService({
			tagPrint: { print, rememberLastPrint: vi.fn(), lastPrint: null },
			settings,
			writeAssetId: vi.fn(async () => {}),
			afterWrites: vi.fn(),
		});
		return { service, settings, print };
	}

	it('loads them, and offers to print once they are there', async () => {
		const { service, settings, print } = unloaded();
		const onsettled = vi.fn();

		await service.start([item(1), item(2)], onsettled);

		expect(settings.load).toHaveBeenCalled();
		expect(print).not.toHaveBeenCalled();
		expect(service.refusal).toMatchObject({ message: 'Loading the printer settings…' });
		expect(service.refusal?.ready).toBeFalsy();

		settings.loaded = true;
		settings.printDisabledReason = null;
		expect(service.refusal?.ready).toBe(true);

		await service.printNow();

		expect(print).toHaveBeenCalledTimes(1);
		expect(service.refusal).toBeNull();
		expect(onsettled).toHaveBeenCalledWith(['i1', 'i2']);
	});

	it('reads the items when it prints, not when it was asked: one was tagged elsewhere since', async () => {
		const { service, settings, print } = unloaded();
		let onServer = [item(1), item(2)];
		const read = vi.fn(async () => onServer);
		await service.start(read, undefined, 2);
		expect(read).not.toHaveBeenCalled();
		onServer = [item(1, '001-040'), item(2)];
		settings.loaded = true;
		settings.printDisabledReason = null;

		await service.printNow();

		expect(settings.reserve).toHaveBeenCalledWith(1);
		expect(await print.mock.calls[0][0]).toEqual([[1040, 1281]]);
	});

	it('a failed read is asked again by the next Print tags', async () => {
		const { service, settings, print } = unloaded();
		settings.loaded = true;
		settings.printDisabledReason = null;
		const read = vi.fn(async () => [item(1), item(2)]).mockRejectedValueOnce(new Error('offline'));
		await service.start(read, undefined, 2);
		expect(service.run?.phase).toBe('failed');
		service.close();
		await service.start(read, undefined, 2);
		expect(service.run?.phase).toBe('done');
		expect(print).toHaveBeenCalledTimes(2);
	});

	it('offers Retry when the load failed, and Retry loads again', async () => {
		const { service, settings } = unloaded();
		await service.start([item(1)]);
		settings.loadFailed = true;
		settings.printDisabledReason = "The printer settings didn't load: Network down";

		expect(service.refusal).toMatchObject({
			message: "The printer settings didn't load: Network down",
			retry: true,
		});

		service.retryLoad();
		expect(settings.load).toHaveBeenCalledTimes(2);
	});

	it('links to Settings when the loaded number turns out to be unset', async () => {
		const { service, settings } = unloaded();
		await service.start([item(1)]);
		settings.loaded = true;
		settings.printDisabledReason = 'Set the Next tag number in Settings → Printer';

		expect(service.refusal).toMatchObject({ settingsLink: true });
		expect(service.refusal?.retry).toBeFalsy();
	});
});
