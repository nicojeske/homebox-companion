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
 * - A failed call marks the tile 'failed' with the reason in plain words; no item, 'empty'.
 *   Both can be read again: one tile (`retry`), every failed one (`retryFailed`), or the tile
 *   becomes a card without a name (`addByHand`).
 */
import { barcode as barcodeApi, type BarcodeLookup } from '$lib/api/barcode';
import { fieldPreferences, vision } from '$lib/api/index';
import type { DetectOptions } from '$lib/api/vision';
import { buildCards, buildHandCard } from '$lib/shelf/cards.svelte';
import { openTiles, pendingTiles, setTileResult, tileForCard } from '$lib/shelf/tiles';
import type { ShelfSessionRecord, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { runPool } from '$lib/services/bulkPool';
import { tagStore } from '$lib/stores/tags.svelte';
import { locationStore } from '$lib/stores/locations.svelte';
import type { DetectionResponse } from '$lib/types';
import { aiFailureReason } from '$lib/utils/aiFailure';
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

/** What reading a tile came to; 'gone': the tile was removed meanwhile, or is being read already. */
type ReadResult = 'cards' | 'empty' | 'failed' | 'cancelled' | 'gone';

interface TagContext {
	knownTags: readonly TagLike[];
	defaultTag: TagLike | null;
}

class MissingPhotoError extends Error {}

/** The words on a tile that couldn't be read. */
function failureReason(error: unknown): string {
	if (error instanceof MissingPhotoError) return 'A photo is missing on this device';
	return aiFailureReason(error) ?? 'The AI is unavailable';
}

const isAbort = (error: unknown) => error instanceof Error && error.name === 'AbortError';

export class ShelfAnalysis {
	private _running = $state(false);
	private _done = $state(0);
	private _total = $state(0);
	private _reading = $state<string[]>([]);
	/** The last default Tag read, for when the settings can't be. */
	private defaultTagId: string | null = null;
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
	/** Tiles at work: being read, waiting for their turn in the run, or being added by hand. */
	get reading(): readonly string[] {
		return this._reading;
	}

	/** Stops the run: calls in flight are dropped, their tiles stay unread. */
	cancel(): void {
		this.controller?.abort();
	}

	/** Reads every tile not yet read (new ones and failed ones). One run at a time. */
	run(): Promise<AnalysisSummary> {
		return this.readAll(this.snapshot(pendingTiles));
	}

	/** Retry all: reads every tile again that couldn't be read. Same progress and rules as `run`. */
	retryFailed(): Promise<AnalysisSummary> {
		return this.readAll(this.snapshot((r) => r.tiles.filter((t) => t.outcome === 'failed')));
	}

	private async readAll(tiles: ShelfTileRecord[]): Promise<AnalysisSummary> {
		const summary: AnalysisSummary = { read: 0, failed: 0, empty: 0, cancelled: false };
		if (this._running || tiles.length === 0) return summary;
		const controller = (this.controller = new AbortController());
		this._running = true;
		this._done = 0;
		this._total = tiles.length;
		const ids = tiles.map((t) => t.id);
		this._reading = [...this._reading, ...ids];
		try {
			const ctx = await this.context();
			await runPool(
				tiles,
				async (tile) => {
					const result = await this.readTile(tile, ctx, controller.signal);
					if (result !== 'cancelled') this._done++;
					this.release([tile.id]);
					return result;
				},
				{
					concurrency: this.deps.concurrency ?? ANALYSIS_CONCURRENCY,
					shouldStop: () => controller.signal.aborted,
					onResult: (_i, result) => {
						if (result === 'cancelled') summary.cancelled = true;
						else if (result !== 'gone') summary[result === 'cards' ? 'read' : result]++;
					},
				}
			);
			if (controller.signal.aborted) summary.cancelled = true;
		} finally {
			this._running = false;
			this.controller = null;
			this.release(ids);
		}
		return summary;
	}

	/** Retry on a tile without items (failed, nothing found, never read): reads only that tile. */
	async retry(tileId: string): Promise<ReadResult> {
		const tile = this.snapshot(openTiles).find((t) => t.id === tileId);
		if (!tile) return 'gone';
		this._reading = [...this._reading, tileId];
		try {
			return await this.readTile(tile, await this.context(), new AbortController().signal);
		} finally {
			this.release([tileId]);
		}
	}

	/** Add by hand: a tile without items becomes a card without a name. False when it can't. */
	async addByHand(tileId: string): Promise<boolean> {
		if (!this.snapshot(openTiles).some((t) => t.id === tileId)) return false;
		this._reading = [...this._reading, tileId];
		try {
			const ctx = await this.context();
			const record = this.deps.record();
			const tile = this.live(tileId);
			if (!record?.location || !tile) return false;
			const card = buildHandCard({
				tile: tileForCard(record, tile),
				location: this.place(record.location),
				...ctx,
			});
			this.deps.update((r) => setTileResult(r, tileId, { cards: [card] }));
			return true;
		} finally {
			this.release([tileId]);
		}
	}

	private release(ids: readonly string[]): void {
		this._reading = this._reading.filter((id) => !ids.includes(id));
	}

	/** The tiles `pick` names as they are now, without the ones at work. */
	private snapshot(pick: (record: ShelfSessionRecord) => ShelfTileRecord[]): ShelfTileRecord[] {
		const record = this.deps.record();
		return (record ? pick(record) : [])
			.filter((t) => !this._reading.includes(t.id))
			.map((t) => ({ ...t, photoIds: [...t.photoIds] }));
	}

	private live(tileId: string): ShelfTileRecord | undefined {
		return this.deps.record()?.tiles.find((t) => t.id === tileId);
	}

	private place(location: string) {
		return { id: location, path: this.deps.pathOf(location) ?? '' };
	}

	private async context(): Promise<TagContext> {
		const [knownTags, defaultTagId] = await Promise.all([
			this.deps.knownTags().catch(() => [] as readonly TagLike[]),
			this.deps.defaultTagId().catch(() => this.defaultTagId),
		]);
		this.defaultTagId = defaultTagId;
		return {
			knownTags,
			defaultTag: defaultTagId ? (knownTags.find((t) => t.id === defaultTagId) ?? null) : null,
		};
	}

	private async readTile(
		tile: ShelfTileRecord,
		ctx: TagContext,
		signal: AbortSignal
	): Promise<ReadResult> {
		if (!this.live(tile.id)) return 'gone';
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
			if (!record?.location) return 'cancelled';
			const now = this.live(tile.id);
			if (!now) return 'gone';
			const cards = buildCards(answer.items, {
				// As it is now: a photo or a code it got while it was being read goes on the card.
				tile: { ...tileForCard(record, now), kind: tile.kind },
				location: this.place(record.location),
				lookup: now.barcode === tile.barcode ? lookup : null,
				...ctx,
			});
			this.deps.update((r) => setTileResult(r, tile.id, { cards }));
			return cards.length > 0 ? 'cards' : 'empty';
		} catch (error) {
			if (signal.aborted || isAbort(error)) return 'cancelled';
			if (!this.live(tile.id)) return 'gone';
			const reason = failureReason(error);
			this.deps.update((r) => setTileResult(r, tile.id, { failed: true, reason }));
			return 'failed';
		}
	}

	private async files(tile: ShelfTileRecord): Promise<File[]> {
		const blobs = await Promise.all(tile.photoIds.map((id) => this.deps.photo(id)));
		return blobs.map((blob, i) => {
			if (!blob) throw new MissingPhotoError(`Photo ${tile.photoIds[i]} is missing`);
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
