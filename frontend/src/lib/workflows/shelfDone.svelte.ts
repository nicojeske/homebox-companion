/**
 * Done's rows (spec #192, #208). The summary of Submit all names the items; their tag number and
 * photo are read from the items themselves, again on every visit and after a print run. An added
 * item counts as tagged only when this session gave it a tag (on its card or by Print tags here),
 * never by its number alone: without the Asset ID ceiling Homebox's automatic number can be in
 * the tag range (#213 G8). Print tags is the bulk run over the added items that carry no tag: an
 * updated item is never among them, and an item that could not be read is not offered (its number
 * is unknown). One run prints up to `MAX_ITEMS`; the rest is offered again afterwards.
 *
 * Move all to… (#213) is the bulk Move with its confirm, toast and batch Undo, over what this run
 * filed on the shelf: the added items, and the updated ones that are there.
 */
import { items as itemsApi } from '$lib/api/items';
import { BulkActions } from '$lib/selection/bulkActions.svelte';
import { Selection } from '$lib/selection/selection.svelte';
import { moveSpec } from '$lib/services/bulkActions';
import { isTagged } from '$lib/utils/assetId';
import { bulkPrintTags, MAX_ITEMS, type PrintTarget } from './bulkPrintTags.svelte';
import { printerSettings } from './printerSettings.svelte';
import type { DoneSummary } from './shelfSubmit.svelte';

export interface ReadItem {
	name: string;
	assetId: string | null;
	thumbnailId: string | null;
	parent?: { id: string } | null;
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
		read: () => Promise<PrintTarget[]>,
		onsettled: (printedIds: string[]) => void,
		count: number
	) => Promise<void>;
	/** The ceiling is missing: a number on an item this session didn't tag may be automatic. */
	automaticNumbers: () => boolean;
}

export class ShelfDone {
	#read = $state<Record<string, ReadItem>>({});
	/** Some item could not be read: its row has no photo or number. */
	unread = $state(false);
	/** Seen on the shelf: an updated item that was never moved there stays where it is. */
	readonly #onShelf: Record<string, true> = {};

	readonly #deps: ShelfDoneDeps;

	constructor(deps?: Partial<ShelfDoneDeps>) {
		this.#deps = {
			getItem: (id) => itemsApi.get(id),
			print: (read, onsettled, count) => bulkPrintTags.start(read, onsettled, count),
			automaticNumbers: () => printerSettings.state?.ceiling_warning === true,
			...deps,
		};
	}

	async load(done: DoneSummary): Promise<void> {
		this.unread = false;
		await Promise.all(
			[...done.added, ...done.updated].map(async ({ id }) => {
				try {
					const item = await this.#deps.getItem(id);
					this.#read[id] = item;
					if (item.parent?.id === done.location.id) this.#onShelf[id] = true;
				} catch {
					this.unread = true;
				}
			})
		);
	}

	/** Added items first, then the updated ones. */
	rows(done: DoneSummary): DoneRow[] {
		const row = (
			item: { id: string; name: string },
			updated: boolean,
			tagged: boolean
		): DoneRow => {
			const read = this.#read[item.id];
			return {
				id: item.id,
				name: read?.name ?? item.name,
				assetId: tagged && read && isTagged(read.assetId) ? read.assetId : null,
				photoId: read?.thumbnailId ?? null,
				updated,
			};
		};
		return [
			...done.added.map((i) => row(i, false, i.tagged)),
			...done.updated.map((i) => row(i, true, true)),
		];
	}

	/** What Move all to… moves. */
	movable(done: DoneSummary): { id: string; name: string }[] {
		return [...done.added, ...done.updated.filter((i) => this.#onShelf[i.id])];
	}

	/** The bulk Move of `movable` to another location: it re-reads each item first. */
	async moveAll(done: DoneSummary, to: { id: string; name: string }): Promise<void> {
		const selection = new Selection<{ id: string; name: string }>();
		selection.selectAll(this.movable(done));
		const bulk = new BulkActions(
			selection,
			({ id, name }) => ({ id, name, photoId: this.#read[id]?.thumbnailId ?? null }),
			{ onsettled: () => void this.load(done) }
		);
		await bulk.propose(moveSpec(to));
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

	/** The items the next Print tags prints: the untagged ones, at most one run of them. */
	nextPrint(done: DoneSummary): DoneRow[] {
		return this.untagged(done).slice(0, MAX_ITEMS);
	}

	/**
	 * Tags for `nextPrint`. The items are read once more while the printer is asked for, so
	 * an item tagged in the meantime reprints its own number instead of taking a second one;
	 * while the ceiling is missing its number may be automatic, and it takes a new one.
	 */
	async printTags(done: DoneSummary): Promise<void> {
		const ids = this.nextPrint(done).map((r) => r.id);
		const read = () =>
			Promise.all(
				ids.map(async (id) => {
					const item = await this.#deps.getItem(id);
					const assetId = this.#deps.automaticNumbers() ? null : item.assetId;
					return { id, name: item.name, photoId: item.thumbnailId, assetId };
				})
			);
		const onsettled = (printedIds: string[]) => {
			for (const item of done.added) if (printedIds.includes(item.id)) item.tagged = true;
			void this.load(done);
		};
		await this.#deps.print(read, onsettled, ids.length);
	}
}
