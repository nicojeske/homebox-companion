/**
 * Find items (spec #46, ticket #170): the AI reads every tile not yet read, one /detect call per
 * tile, in the bulk pool (a few at a time; the server's token bucket paces the rest). Each
 * result lands in the session as it arrives, so a session that dies mid-analysis resumes on
 * Capture with the unread tiles.
 *
 * - One thing: `single_item` with ALL the tile's photos (probe #165: later photos are used, 1 to
 *   5 photos always give one card). A barcode on the tile is looked up first and a hit goes
 *   along as context (always, probe #165). The Quick-add flag keeps the call to one item and
 *   spares the compressed copies the upload route makes itself.
 * - Several things: multi-item mode with the tile's one photo: a card per item found.
 * - A failed call marks the tile 'failed' (Retry reads only that tile); no item, 'empty'.
 */
import { barcode as barcodeApi, type BarcodeLookup } from '$lib/api/barcode';
import { fieldPreferences, vision } from '$lib/api/index';
import type { DetectOptions } from '$lib/api/vision';
import { buildCards } from '$lib/shelf/cards.svelte';
import { pendingTiles, setTileResult } from '$lib/shelf/tiles';
import type { ShelfSessionRecord, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { runPool } from '$lib/services/bulkPool';
import { tagStore } from '$lib/stores/tags.svelte';
import { locationStore } from '$lib/stores/locations.svelte';
import type { DetectionResponse } from '$lib/types';
import type { TagLike } from '$lib/utils/tagMatch';
import { shelfSession } from './shelfSession.svelte';
import { lookupContext } from './quickAddAi.svelte';

/** Tiles read at once. A call takes 10 to 17 s; the server limiter holds back any excess. */
export const ANALYSIS_CONCURRENCY = 8;
/** Five photos with a product context can take a while; the default 60 s is too tight. */
const AI_TIMEOUT_MS = 120_000;

export interface ShelfAnalysisDeps {
	record: () => ShelfSessionRecord | null;
	update: (change: (record: ShelfSessionRecord) => void) => void;
	photo: (id: string) => Promise<Blob | null>;
	detect: (files: File[], options: DetectOptions) => Promise<DetectionResponse>;
	lookup: (gtin: string, signal: AbortSignal) => Promise<BarcodeLookup | null>;
	knownTags: () => Promise<readonly TagLike[]>;
	defaultTagId: () => Promise<string | null>;
	pathOf: (locationId: string) => string | null;
	concurrency?: number;
}

export interface AnalysisSummary {
	/** Tiles that gave cards. */
	read: number;
	failed: number;
	empty: number;
	/** The run was cancelled before it finished. */
	cancelled: boolean;
}

const isAbort = (error: unknown) => error instanceof Error && error.name === 'AbortError';

export class ShelfAnalysis {
	private _running = $state(false);
	private _done = $state(0);
	private _total = $state(0);
	private _retrying = $state<string[]>([]);
	private controller: AbortController | null = null;

	constructor(private readonly deps: ShelfAnalysisDeps) {}

	get running(): boolean {
		return this._running;
	}
	/** Tiles read so far in this run, and the run's size. */
	get done(): number {
		return this._done;
	}
	get total(): number {
		return this._total;
	}
	/** Tiles being read again by Retry. */
	get retrying(): readonly string[] {
		return this._retrying;
	}

	/** Stops the run: calls in flight are dropped, their tiles stay unread. */
	cancel(): void {
		this.controller?.abort();
	}

	/** Reads every tile not yet read (new ones and failed ones). One run at a time. */
	async run(): Promise<AnalysisSummary> {
		const tiles = this.snapshotTiles();
		const summary: AnalysisSummary = { read: 0, failed: 0, empty: 0, cancelled: false };
		if (this._running || tiles.length === 0) return summary;
		const controller = (this.controller = new AbortController());
		this._running = true;
		this._done = 0;
		this._total = tiles.length;
		try {
			const ctx = await this.context();
			await runPool(
				tiles,
				async (tile) => {
					const result = await this.readTile(tile, ctx, controller.signal);
					if (result !== 'cancelled') this._done++;
					return result;
				},
				{
					concurrency: this.deps.concurrency ?? ANALYSIS_CONCURRENCY,
					shouldStop: () => controller.signal.aborted,
					onResult: (_i, result) => {
						if (result === 'cancelled') summary.cancelled = true;
						else summary[result === 'cards' ? 'read' : result]++;
					},
				}
			);
			if (controller.signal.aborted) summary.cancelled = true;
		} finally {
			this._running = false;
			this.controller = null;
		}
		return summary;
	}

	/** Retry on a failed tile: reads only that tile. */
	async retry(tileId: string): Promise<'cards' | 'empty' | 'failed' | 'cancelled' | 'gone'> {
		const tile = this.snapshotTiles().find((t) => t.id === tileId);
		if (!tile || this._retrying.includes(tileId)) return 'gone';
		this._retrying = [...this._retrying, tileId];
		try {
			return await this.readTile(tile, await this.context(), new AbortController().signal);
		} finally {
			this._retrying = this._retrying.filter((id) => id !== tileId);
		}
	}

	private snapshotTiles(): ShelfTileRecord[] {
		const record = this.deps.record();
		return record ? pendingTiles(record).map((t) => ({ ...t, photoIds: [...t.photoIds] })) : [];
	}

	private async context() {
		const [knownTags, defaultTagId] = await Promise.all([
			this.deps.knownTags().catch(() => [] as readonly TagLike[]),
			this.deps.defaultTagId().catch(() => null),
		]);
		return {
			knownTags,
			defaultTag: defaultTagId ? (knownTags.find((t) => t.id === defaultTagId) ?? null) : null,
		};
	}

	private async readTile(
		tile: ShelfTileRecord,
		ctx: { knownTags: readonly TagLike[]; defaultTag: TagLike | null },
		signal: AbortSignal
	): Promise<'cards' | 'empty' | 'failed' | 'cancelled'> {
		try {
			const files = await this.files(tile);
			const one = tile.kind === 'one';
			// A lookup that fails is no reason to fail the tile: the photos carry it.
			const lookup =
				one && tile.barcode ? await this.deps.lookup(tile.barcode, signal).catch(() => null) : null;
			if (signal.aborted) return 'cancelled';
			const answer = await this.deps.detect(files, {
				singleItem: one,
				quickAdd: one,
				// Submit all uploads the tile's own photos: compressed copies would be thrown away.
				compressedCopies: false,
				extraInstructions: lookupContext(lookup),
				signal,
				timeout: AI_TIMEOUT_MS,
			});
			if (signal.aborted) return 'cancelled';
			const record = this.deps.record();
			const location = record?.location;
			if (!location) return 'cancelled';
			const cards = buildCards(answer.items, {
				tile,
				location: { id: location, path: this.deps.pathOf(location) ?? '' },
				lookup,
				...ctx,
			});
			this.deps.update((r) => setTileResult(r, tile.id, { cards }));
			return cards.length > 0 ? 'cards' : 'empty';
		} catch (error) {
			if (signal.aborted || isAbort(error)) return 'cancelled';
			this.deps.update((r) => setTileResult(r, tile.id, { failed: true }));
			return 'failed';
		}
	}

	private async files(tile: ShelfTileRecord): Promise<File[]> {
		const blobs = await Promise.all(tile.photoIds.map((id) => this.deps.photo(id)));
		return blobs.map((blob, i) => {
			if (!blob) throw new Error(`Photo ${tile.photoIds[i]} is missing`);
			return blob instanceof File
				? blob
				: new File([blob], `${tile.photoIds[i]}.jpg`, { type: blob.type || 'image/jpeg' });
		});
	}
}

export const shelfAnalysis = new ShelfAnalysis({
	record: () => shelfSession.record,
	update: (change) => shelfSession.update(change),
	photo: (id) => shelfSession.photoBlob(id),
	detect: (files, options) =>
		vision.detect(files[0], { ...options, additionalImages: files.slice(1) }),
	lookup: (gtin, signal) => barcodeApi.lookup(gtin, { signal }),
	knownTags: async () => tagStore.fetchTags().catch(() => tagStore.tags),
	defaultTagId: async () => {
		const prefs = await fieldPreferences.get();
		return prefs.default_tag_id;
	},
	pathOf: (id) => locationStore.pathOf(id) ?? null,
});
