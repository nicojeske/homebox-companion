/**
 * The photo AI on the Quick-add form (spec #42, ticket #115): every time a photo is added,
 * the AI looks at all the photos again (one call, the server's Quick-add path of
 * detect: one item, no duplicate matching) and its answer goes through the form's merge rule.
 * A removed photo starts no run by itself; a run still going is restarted without it.
 * Empty fields fill with the AI chip; a differing value for a filled field (the AI's own
 * earlier answer included) only becomes an "AI: ... use" pill. A run still going when the next
 * one starts is cancelled; no photos, no call.
 *
 * Tags (#116) hook in through `onAnswer`, which gets the whole answer (`tag_ids`, `suggested_tags`).
 *
 * Tell the AI: the form's `aiNote` goes with every run as context, and `tell` asks `/correct`
 * with the photos, the fields and the note (one call shared with the photo runs: each cancels
 * the other). Its answer fills or replaces every field not typed; typed ones get a pill. The
 * status then names what really changed.
 *
 * A run can be cancelled (`cancel`: the form stays as it was) and a failed one repeated
 * (`retry`: the photo reading, or the note). Each photo remembers that it was read, so one that
 * never was (a cancel, a reload mid-run) offers `readPhotos`.
 *
 * A barcode lookup that arrives after the photos starts one more run, unless the fields it could
 * check are already filled; what that run filled is remembered for "Not this product"
 * (`dropLookupRead`).
 */
import type { BarcodeLookup } from '$lib/api/barcode';
import { vision } from '$lib/api/vision';
import { tagStore } from '$lib/stores/tags.svelte';
import type { DetectedItem, MergeItem } from '$lib/types';
import { aiFailureReason } from '$lib/utils/aiFailure';
import type { TagLike } from '$lib/utils/tagMatch';
import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
	FIELD_LABELS,
	type FieldName,
	type FillResult,
	type QuickAddForm,
} from './quickAddForm.svelte';
import type { QuickAddPhotos } from './quickAddPhotos.svelte';

/** Five photos with a product context can take a while; the default 60 s is too tight. */
const AI_TIMEOUT_MS = 120_000;

export type AiStatus = 'idle' | 'looking' | 'filled' | 'corrected' | 'nothing' | 'unavailable';

/** What Tell the AI did: 'split' is the host's (several items), 'cancelled' another run took over. */
export type TellResult = 'applied' | 'split' | 'nothing' | 'failed' | 'cancelled';

export interface TellOptions {
	/** Runs before the call (the shelf card syncs its photos). */
	before?: () => Promise<void>;
	/**
	 * Called with a one-item answer after the fields were filled (the card's custom fields).
	 * Returns the names of what it changed, for the status.
	 */
	applied?: (item: DetectedItem) => readonly string[];
	/**
	 * An answer of several items (the shelf card splits). Without it the call asks for one item
	 * and the first answer is used.
	 */
	several?: (items: DetectedItem[]) => Promise<void>;
}

export interface QuickAddAiOptions {
	/**
	 * Called with every answer: the seam for AI Tags (#116). Resolves to what it did to them, and
	 * does nothing once `signal` aborted (Cancel, or another run took over).
	 */
	onAnswer?: (item: DetectedItem, signal: AbortSignal) => Promise<FillResult>;
	/**
	 * More for the AI to go on, joined to the barcode lookup's context (the shelf scan's card
	 * form names the item a several-things card is about). Read at each run.
	 */
	context?: () => string | undefined;
}

/** The answer's text fields, in the order they are applied (Quick-add's and the shelf cards'). */
export function answerFields(item: DetectedItem): [FieldName, string][] {
	const price = item.purchase_price;
	return [
		['name', item.name ?? ''],
		['description', item.description ?? ''],
		['quantity', item.quantity != null ? String(item.quantity) : ''],
		['manufacturer', item.manufacturer ?? ''],
		['model', item.model_number ?? ''],
		['serial', item.serial_number ?? ''],
		['price', price != null && price > 0 ? String(price) : ''],
		['purchasedFrom', item.purchase_from ?? ''],
		['notes', item.notes ?? ''],
	];
}

/**
 * What a barcode lookup found, worded for the AI to confirm or correct from the photos; undefined
 * without a hit. Quick-add and the shelf scan's per-tile analysis (#170) share it.
 */
export function lookupContext(lookup: BarcodeLookup | null): string | undefined {
	if (lookup?.status !== 'hit' || !lookup.product) return undefined;
	const { title, brand, model, category } = lookup.product;
	const known = [
		['Title', title],
		['Brand', brand],
		['Model', model],
		['Category', category],
	]
		.filter(([, v]) => v)
		.map(([k, v]) => `${k}: ${v}`)
		.join('; ');
	return `A barcode lookup found this product: ${known}. Use the photos to confirm or correct it.`;
}

/** Tell the AI's note, worded as context for a photo run; undefined when the box is empty. */
export function noteContext(note: string): string | undefined {
	const text = note.trim();
	return text ? `What the person says about this item (follow it): ${text}` : undefined;
}

/** The form's fields as `/correct` takes them. */
export function formItem(form: QuickAddForm): MergeItem {
	const text = (name: FieldName) => form.field(name).value.trim() || null;
	const quantity = Math.trunc(Number(form.field('quantity').value));
	const price = Number(text('price')?.replace(',', '.'));
	return {
		name: form.field('name').value.trim(),
		quantity: Number.isFinite(quantity) && quantity >= 1 ? quantity : 1,
		description: text('description'),
		manufacturer: text('manufacturer'),
		model_number: text('model'),
		serial_number: text('serial'),
		purchase_price: Number.isFinite(price) && price > 0 ? price : null,
		purchase_from: text('purchasedFrom'),
		notes: text('notes'),
	};
}

/** The AI's Tags as names: existing ones by id, new ones as it suggested them. */
export function aiTagNames(
	item: DetectedItem & { suggested_tags?: string[] | null },
	known: readonly TagLike[]
): string[] {
	return [
		...(item.tag_ids ?? []).flatMap((id) => known.find((t) => t.id === id)?.name ?? []),
		...(item.suggested_tags ?? []),
	];
}

/**
 * The AI's Tags (#116): existing ones by id, new ones by name; the form decides chip or offer.
 * Nothing when `signal` aborted while the known Tags were read.
 */
export async function offerAiTags(
	form: QuickAddForm,
	item: DetectedItem & { suggested_tags?: string[] | null },
	signal?: AbortSignal
): Promise<FillResult> {
	const known = await tagStore.fetchTags().catch(() => tagStore.tags);
	if (signal?.aborted) return 'ignored';
	return form.offerAiTags(aiTagNames(item, known), known);
}

/** The answer's custom field values that have text (display name to text). */
export function filledCustomFields(item: DetectedItem): Record<string, string> {
	return Object.fromEntries(
		Object.entries(item.custom_fields ?? {}).filter(([, v]) => v && v.trim())
	);
}

export class QuickAddAi {
	private _status = $state<AiStatus>('idle');
	private _photoCount = $state(0);
	/** The run going on was started by a barcode lookup. */
	private _checking = $state(false);
	/** The last run sent the note. */
	private _withNote = $state(false);
	private _telling = $state(false);
	private _startedAt = $state<number | null>(null);
	/** What the last Tell the AI changed, by name, and whether it offered values instead. */
	private _changed = $state<{ names: string[]; offered: boolean }>({ names: [], offered: false });
	/** The run that failed last: why, and how to do it again. */
	private _failed = $state.raw<{
		reason: string | null;
		again: () => Promise<TellResult | null>;
	} | null>(null);
	/** Ids of the photos the AI has read: the big photo makes room only for new ones. */
	private readIds: string[] = [];
	private enabled: () => boolean = () => true;
	private controller: AbortController | null = null;
	/** The photo set and ids last looked at: what is new starts a run. */
	private seenKey = '';
	private readonly seenIds = new SvelteSet<string>();
	private seenLookup = '';
	/** The photos the running call was given. */
	private sent: string[] = [];
	/** What the run a lookup started put on the form, to take back with the product. */
	private lookupRead: {
		code: string;
		fields: [FieldName, string][];
		tagIds: string[];
		offers: string[];
		photoIds: string[];
	} | null = null;

	constructor(
		private readonly form: QuickAddForm,
		private readonly photos: QuickAddPhotos,
		private readonly options: QuickAddAiOptions = {}
	) {}

	get status(): AiStatus {
		return this._status;
	}

	/** Tell the AI's call is running. */
	get telling(): boolean {
		return this._telling;
	}

	/** A photo on the form was never read (and nothing is reading now). */
	get unread(): boolean {
		return this._startedAt === null && this.photos.items.some((p) => !p.read);
	}

	/** "Read the photos": one run over them. */
	async readPhotos(): Promise<void> {
		if (this.enabled()) await this.refresh();
	}

	/** When the running call started (`Date.now()`); null when none runs. */
	get startedAt(): number | null {
		return this._startedAt;
	}

	/** The last run failed and `retry` repeats it. */
	get canRetry(): boolean {
		return this._failed !== null;
	}

	/** The AI status line under the photos; null when there is nothing to say. */
	get statusText(): string | null {
		switch (this._status) {
			case 'looking': {
				if (this._checking)
					return `Checking the ${this._photoCount === 1 ? 'photo' : 'photos'} against the barcode…`;
				const photos = `${this._photoCount} ${this._photoCount === 1 ? 'photo' : 'photos'}`;
				return `Looking at ${photos}${this._withNote ? ' with your note' : ''}…`;
			}
			case 'filled':
				return this._withNote
					? 'Filled empty fields · with your note'
					: 'Filled empty fields · another photo refines it';
			case 'corrected':
				if (this._changed.names.length > 0) return `Changed: ${this._changed.names.join(', ')}`;
				return this._changed.offered ? 'Nothing changed · see its suggestions' : 'Nothing changed';
			case 'nothing':
				return "Couldn't tell what this is · another photo may help";
			case 'unavailable':
				return `${this._failed?.reason ?? 'AI unavailable'} · type the rest`;
			default:
				return null;
		}
	}

	/** Which photos are on the form, ignoring order (making another primary is not a new look). */
	private key(): string {
		return this.photos.items
			.map((p) => p.id)
			.sort()
			.join(',');
	}

	/** The current photos are known and start no run (they came back with a restored draft). */
	settle(): void {
		this.seenKey = this.key();
		for (const photo of this.photos.items) this.seenIds.add(photo.id);
		this.seenLookup = this.lookupKey();
	}

	/** The product the barcode lookup found, as a key; empty without a hit. */
	private lookupKey(): string {
		const lookup = this.form.lookup;
		return lookup?.status === 'hit' ? lookup.code : '';
	}

	/** Cancel a run in progress and clear the status; the form stays as it was. */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this._startedAt = null;
		this._telling = false;
		this._checking = false;
		this._failed = null;
		this._status = 'idle';
	}

	/**
	 * Do what failed again: the photo reading (null), or the note (what `tell` gives). Null too
	 * when nothing failed or the form is not open for the AI (saving, confirming).
	 */
	async retry(): Promise<TellResult | null> {
		if (!this._failed || !this.enabled()) return null;
		return this._failed.again();
	}

	/** Start a call, cancelling the one still going (a photo run or Tell the AI). */
	private begin(note: string): AbortController {
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		this._photoCount = this.photos.items.length;
		this.sent = this.photos.items.map((p) => p.id);
		this._checking = false;
		this._withNote = note !== '';
		this._startedAt = Date.now();
		this._telling = false;
		this._failed = null;
		this._status = 'looking';
		return controller;
	}

	/** The run is over, unless another one took its place. */
	private end(controller: AbortController): void {
		if (this.controller !== controller) return;
		this.controller = null;
		this._startedAt = null;
		this._telling = false;
	}

	private fail(error: unknown, again: () => Promise<TellResult | null>): void {
		this._failed = { reason: aiFailureReason(error), again };
		this._status = 'unavailable';
	}

	/** The AI read these photos: the big photo makes room, once for each new photo. */
	private photosRead(sent: readonly string[]): void {
		this.photos.markRead(sent);
		const fresh = this.photos.items.filter((p) => !this.readIds.includes(p.id));
		if (fresh.length === 0) return;
		this.readIds = this.photos.items.map((p) => p.id);
		this.photos.shrink();
	}

	/**
	 * Tell the AI: `/correct` with the photos, the fields and the form's note. A one-item answer
	 * goes to `onAnswer`, then fills or replaces every field not typed (typed ones get a pill).
	 */
	tell(options: TellOptions = {}): Promise<TellResult> {
		return this.send(this.form.aiNote.trim(), options);
	}

	private async send(note: string, options: TellOptions): Promise<TellResult> {
		if (this._telling || this.photos.items.length === 0 || !note) return 'failed';
		const controller = this.begin(note);
		const sent = this.sent;
		this._telling = true;
		try {
			await options.before?.();
			if (controller.signal.aborted) return 'cancelled';
			const files = this.photos.items.map((p) => p.file);
			const response = await vision.correct(files, formItem(this.form), note, {
				signal: controller.signal,
				singleItem: !options.several,
				timeout: AI_TIMEOUT_MS,
			});
			if (controller.signal.aborted) return 'cancelled';
			const [first, ...more] = response.items;
			if (!first) {
				this.photosRead(sent);
				this._status = 'nothing';
				return 'nothing';
			}
			if (more.length > 0 && options.several) {
				this._startedAt = null;
				this._status = 'idle';
				await options.several(response.items);
				return 'split';
			}
			// The Tags first: they may wait for the network, and a Cancel then must find the form untouched.
			const tags = await this.options.onAnswer?.(first, controller.signal);
			if (controller.signal.aborted) return 'cancelled';
			const results = answerFields(first).map(
				([name, value]) => [FIELD_LABELS[name], this.form.correct(name, value)] as const
			);
			if (tags) results.push(['Tags', tags]);
			const custom = options.applied?.(first) ?? [];
			this._changed = {
				names: [...results.filter(([, did]) => did === 'filled').map(([name]) => name), ...custom],
				offered: results.some(([, did]) => did === 'pill'),
			};
			this._status = 'corrected';
			this.photosRead(sent);
			return 'applied';
		} catch (error) {
			if (controller.signal.aborted) return 'cancelled';
			// The note as the box has it now; the one that failed when it was cleared since.
			this.fail(error, () => this.send(this.form.aiNote.trim() || note, options));
			return 'failed';
		} finally {
			this.end(controller);
		}
	}

	/**
	 * Run the AI over the form's photos now, cancelling a run still going. Resolves when the
	 * answer is applied (or the run is cancelled or failed). `reason` 'lookup': a barcode lookup
	 * asked, so the status says so and what it fills can be taken back.
	 */
	async refresh(reason?: 'lookup'): Promise<void> {
		const files = this.photos.items.map((p) => p.file);
		if (files.length === 0) {
			this.cancel();
			return;
		}
		const controller = this.begin(this.form.aiNote.trim());
		const sent = this.sent;
		const code = reason === 'lookup' ? this.lookupKey() : '';
		this._checking = code !== '';
		const unread = this.photos.items.filter((p) => !p.read).map((p) => p.id);
		try {
			const response = await vision.detect(files[0], {
				singleItem: true,
				quickAdd: true,
				additionalImages: files.slice(1),
				extraInstructions: this.context(),
				signal: controller.signal,
				timeout: AI_TIMEOUT_MS,
			});
			if (controller.signal.aborted) return;
			const item = response.items[0];
			if (!item) {
				this.photosRead(sent);
				this._status = 'nothing';
				return;
			}
			// The Tags first, as in `send`: a Cancel or the next item must find the form untouched.
			const tagsBefore = this.form.tags.map((t) => t.id);
			const offersBefore = [...this.form.tagOffers];
			await this.options.onAnswer?.(item, controller.signal);
			if (controller.signal.aborted) return;
			this.photosRead(sent);
			const filled: [FieldName, string][] = [];
			for (const [name, value] of answerFields(item)) {
				const did = this.form.fill(name, value, 'ai');
				if (did === 'ignored') continue;
				const field = this.form.field(name);
				const given =
					did === 'filled' ? field.value : field.pills.find((p) => p.source === 'ai')?.value;
				if (given !== undefined) filled.push([name, given]);
			}
			if (code) {
				this.lookupRead = {
					code,
					fields: filled,
					tagIds: this.form.tags.map((t) => t.id).filter((id) => !tagsBefore.includes(id)),
					offers: this.form.tagOffers.filter((o) => !offersBefore.includes(o)),
					photoIds: unread,
				};
			}
			this._status = 'filled';
		} catch (error) {
			// A cancelled run is not a failure; the run that cancelled it owns the status.
			if (controller.signal.aborted) return;
			this.fail(error, async () => {
				await this.refresh(reason);
				return null;
			});
		} finally {
			this.end(controller);
		}
	}

	/** What the barcode lookup found, the host's context and the person's note. */
	private context(): string | undefined {
		const parts = [
			lookupContext(this.form.lookup),
			this.options.context?.(),
			noteContext(this.form.aiNote),
		].filter(Boolean);
		return parts.length > 0 ? parts.join(' ') : undefined;
	}

	/**
	 * "Not this product": stop the run the lookup started, or take back what it filled and nobody
	 * edited since. Photos only that run had read are unread again.
	 */
	dropLookupRead(): void {
		if (this._checking && this._startedAt !== null) this.cancel();
		const read = this.lookupRead;
		this.lookupRead = null;
		if (!read || read.code !== this.lookupKey()) return;
		for (const [name, value] of read.fields) this.form.takeBack(name, value, 'ai');
		this.form.takeBackTags(read.tagIds, read.offers);
		this.photos.markRead(read.photoIds, false);
	}

	/** Every photo was read and the fields a lookup could be checked against are all filled. */
	private nothingToCheck(): boolean {
		const filled = (name: FieldName) => this.form.field(name).value.trim() !== '';
		return (
			this.controller === null &&
			this.photos.items.every((p) => p.read) &&
			(['name', 'description', 'manufacturer', 'model'] as const).every(filled) &&
			(this.form.tags.length > 0 || this.form.tagOffers.length > 0)
		);
	}

	/**
	 * Run whenever a photo is added, or a lookup arrives after the photos. `enabled` is false while
	 * the form is saving or showing the confirmation: photos leaving then (uploaded) are no reason
	 * to look again. Returns the stop function.
	 */
	watch(enabled: () => boolean): () => void {
		this.settle();
		this.enabled = enabled;
		return $effect.root(() => {
			$effect(() => {
				const key = this.key();
				const lookup = this.lookupKey();
				const on = enabled();
				// A lookup that arrives after the photos is new context: look once more.
				const lookupArrived = lookup !== '' && lookup !== this.seenLookup && key !== '';
				this.seenLookup = lookup;
				if (key === this.seenKey && !lookupArrived) return;
				this.seenKey = key;
				untrack(() => this.changed(on, lookupArrived));
			});
			return () => this.cancel();
		});
	}

	/** The photos or the lookup changed: run, restart the run going, or leave it. */
	private changed(on: boolean, lookupArrived: boolean): void {
		const items = this.photos.items;
		const added = items.some((p) => !this.seenIds.has(p.id) && !p.read);
		for (const photo of items) this.seenIds.add(photo.id);
		if (!on || items.length === 0) return this.cancel();
		if (added) void this.refresh();
		else if (lookupArrived) {
			if (!this.nothingToCheck()) void this.refresh('lookup');
		} else if (this.controller && this.sent.join() !== items.map((p) => p.id).join()) {
			void this.refresh(this._checking ? 'lookup' : undefined);
		}
	}
}
