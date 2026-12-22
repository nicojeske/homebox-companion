/**
 * Print tag on a one-thing tile (spec #46, ticket #169), the Quick-add pattern: reserve two
 * numbers, the first goes onto the tile, the second is a spare asset tag. Homebox only learns the
 * number at Submit all, so a discarded tile leaves a printed spare, which is harmless. A tile that
 * was read while its tag printed has its card by then: the number goes there.
 */
import { setCardNumber } from '$lib/shelf/printN';
import { setTileNumber, canPrintTag } from '$lib/shelf/tiles';
import { placeOf } from '$lib/shelf/numbers';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { formatAssetId } from '$lib/utils/assetId';
import type { ToastAction } from '$lib/stores/ui.svelte';
import { TagPrintError, pairUp, type TagPair, type TagPrintOptions } from './tagPrint.svelte';

const SPARE = '· spare ';

export interface ShelfTilePrintTagDeps {
	record(): ShelfSessionRecord | null;
	update(fn: (record: ShelfSessionRecord) => void): void;
	reserve(count: number): Promise<number[]>;
	print(
		pairs: Promise<TagPair[]>,
		options?: Pick<TagPrintOptions, 'retry'>
	): Promise<{ pairs: TagPair[] }>;
	reprintLastAction(): ToastAction;
	/** Toast the result with its Reprint last button. */
	notify(message: string, action: ToastAction): void;
	/** Toast a failure the print pipeline did not already explain. */
	fail(message: string): void;
}

export class ShelfTilePrintTag {
	private _printing = $state<string | null>(null);

	constructor(private readonly deps: ShelfTilePrintTagDeps) {}

	/** The tile being printed for, or null. */
	get printingTile(): string | null {
		return this._printing;
	}

	/** Print tag shows on a one-thing tile without a number. */
	visible(tileId: string): boolean {
		const tile = this.deps.record()?.tiles.find((t) => t.id === tileId);
		return !!tile && canPrintTag(tile);
	}

	/** Call straight from the click (the printer picker needs the gesture). True when printed. */
	async print(tileId: string): Promise<boolean> {
		if (this._printing || !this.visible(tileId)) return false;
		this._printing = tileId;
		try {
			const run = await this.deps.print(this.deps.reserve(2).then(pairUp), {
				retry: (same) => this.finish(tileId, same[0]),
			});
			return this.finish(tileId, run.pairs[0]);
		} catch (error) {
			// The pipeline already toasted a TagPrintError (numbers and Reprint last).
			if (!(error instanceof TagPrintError)) this.deps.fail('Printing failed');
			return false;
		} finally {
			this._printing = null;
		}
	}

	private finish(tileId: string, [own, spare]: TagPair): boolean {
		const assetId = formatAssetId(own);
		let place: string | null = null;
		this.deps.update((r) => {
			if (setTileNumber(r, tileId, assetId)) {
				place = placeOf(r, tileId);
				return;
			}
			// Print tag is only on a one-thing tile, which gives one card.
			const card = r.cards.find((c) => c.tileId === tileId);
			if (card && setCardNumber(r, card.id, assetId)) place = placeOf(r, card.id);
		});
		this.deps.notify(
			place
				? `Printed ${assetId} for ${place} ${SPARE}${formatAssetId(spare)}`
				: `Printed ${assetId} and ${formatAssetId(spare)} · both spare`,
			this.deps.reprintLastAction()
		);
		return place !== null;
	}
}
