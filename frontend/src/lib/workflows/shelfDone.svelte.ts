/**
 * Done's rows (spec #192, #208). The summary of Submit all names the items; their tag number and
 * photo are read from the items themselves, again on every visit and after a print run, so a tag
 * given elsewhere counts. Print tags is the bulk run over the added items that carry no tag: an
 * updated item is never among them, and an item that could not be read is not offered (its number
 * is unknown).
 */
import { items as itemsApi } from '$lib/api/items';
import { isTagged } from '$lib/utils/assetId';
import { bulkPrintTags, type PrintTarget } from './bulkPrintTags.svelte';
import type { DoneSummary } from './shelfSubmit.svelte';

export interface ReadItem {
	name: string;
	assetId: string | null;
	thumbnailId: string | null;
}

export interface DoneRow {
	id: string;
	name: string;
	/** A tag number, or null while unread or not tagged. */
	assetId: string | null;
	photoId: string | null;
	/** An existing item that was updated, not added. */
	updated: boolean;
}

export interface ShelfDoneDeps {
	getItem: (id: string) => Promise<ReadItem>;
	/** The bulk Print tags run: call it from the click (the printer picker needs the gesture). */
	print: (
		targets: Promise<PrintTarget[]>,
		onsettled: (printedIds: string[]) => void,
		count: number
	) => Promise<void>;
}

export class ShelfDone {
	#read = $state<Record<string, ReadItem>>({});
	/** Some item could not be read: its row has no photo or number. */
	unread = $state(false);

	readonly #deps: ShelfDoneDeps;

	constructor(deps?: Partial<ShelfDoneDeps>) {
		this.#deps = {
			getItem: (id) => itemsApi.get(id),
			print: (targets, onsettled, count) => bulkPrintTags.start(targets, onsettled, count),
			...deps,
		};
	}

	async load(done: DoneSummary): Promise<void> {
		this.unread = false;
		await Promise.all(
			[...done.added, ...done.updated].map(async ({ id }) => {
				try {
					this.#read[id] = await this.#deps.getItem(id);
				} catch {
					this.unread = true;
				}
			})
		);
	}

	/** Added items first, then the updated ones. */
	rows(done: DoneSummary): DoneRow[] {
		const row = (item: { id: string; name: string }, updated: boolean): DoneRow => {
			const read = this.#read[item.id];
			return {
				id: item.id,
				name: read?.name ?? item.name,
				assetId: read && isTagged(read.assetId) ? read.assetId : null,
				photoId: read?.thumbnailId ?? null,
				updated,
			};
		};
		return [...done.added.map((i) => row(i, false)), ...done.updated.map((i) => row(i, true))];
	}

	/** The added items known to carry no tag. */
	untagged(done: DoneSummary): DoneRow[] {
		return this.rows(done).filter((r) => !r.updated && !r.assetId && this.#read[r.id]);
	}

	/** How many added items are tagged; the summary's count until all of them are read. */
	tagged(done: DoneSummary): number {
		if (!done.added.every((i) => this.#read[i.id])) return done.tagged;
		return this.rows(done).filter((r) => !r.updated && r.assetId).length;
	}

	/**
	 * Tags for the untagged added items. They are read once more while the printer is asked for, so
	 * an item tagged in the meantime reprints its own number instead of taking a second one.
	 */
	async printTags(done: DoneSummary): Promise<void> {
		const ids = this.untagged(done).map((r) => r.id);
		const targets = Promise.all(
			ids.map(async (id) => {
				const item = await this.#deps.getItem(id);
				return { id, name: item.name, photoId: item.thumbnailId, assetId: item.assetId };
			})
		);
		await this.#deps.print(targets, () => void this.load(done), ids.length);
	}
}
