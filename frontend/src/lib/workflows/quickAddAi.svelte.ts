/**
 * The photo AI on the Quick-add form (spec #42, ticket #115): every time a photo is added or
 * removed, the AI looks at all the photos again (one call, the server's Quick-add path of
 * detect: one item, no duplicate matching) and its answer goes through the form's merge rule.
 * Empty fields fill with the AI chip; a differing value for a filled field (the AI's own
 * earlier answer included) only becomes an "AI: ... use" pill. A run still going when the next
 * one starts is cancelled; no photos, no call.
 *
 * Tags (#116) hook in through `onAnswer`, which gets the whole answer (`tag_ids`, `suggested_tags`).
 */
import type { BarcodeLookup } from '$lib/api/barcode';
import { vision } from '$lib/api/vision';
import { tagStore } from '$lib/stores/tags.svelte';
import type { DetectedItem } from '$lib/types';
import type { TagLike } from '$lib/utils/tagMatch';
import { untrack } from 'svelte';
import type { FieldName, QuickAddForm } from './quickAddForm.svelte';
import type { QuickAddPhotos } from './quickAddPhotos.svelte';

/** Five photos with a product context can take a while; the default 60 s is too tight. */
const AI_TIMEOUT_MS = 120_000;

export type AiStatus = 'idle' | 'looking' | 'filled' | 'nothing' | 'unavailable';

export interface QuickAddAiOptions {
	/** Called with every answer (after the fields were filled): the seam for AI Tags (#116). */
	onAnswer?: (item: DetectedItem) => void;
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

/** The AI's Tags (#116): existing ones by id, new ones by name; the form decides chip or offer. */
export async function offerAiTags(
	form: QuickAddForm,
	item: DetectedItem & { suggested_tags?: string[] | null }
): Promise<void> {
	const known = await tagStore.fetchTags().catch(() => tagStore.tags);
	form.offerAiTags(aiTagNames(item, known), known);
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
	private controller: AbortController | null = null;
	private seen = '';
	private seenLookup = '';

	constructor(
		private readonly form: QuickAddForm,
		private readonly photos: QuickAddPhotos,
		private readonly options: QuickAddAiOptions = {}
	) {}

	get status(): AiStatus {
		return this._status;
	}

	/** The AI status line under the photos; null when there is nothing to say. */
	get statusText(): string | null {
		switch (this._status) {
			case 'looking':
				return `Looking at ${this._photoCount} ${this._photoCount === 1 ? 'photo' : 'photos'}…`;
			case 'filled':
				return 'Filled empty fields · another photo refines it';
			case 'nothing':
				return "Couldn't tell what this is · another photo may help";
			case 'unavailable':
				return 'AI unavailable · type the rest';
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

	/** The current photos are known and need no run (they came back with a restored draft). */
	settle(): void {
		this.seen = this.key();
		this.seenLookup = this.lookupKey();
	}

	/** The product the barcode lookup found, as a key; empty without a hit. */
	private lookupKey(): string {
		const lookup = this.form.lookup;
		return lookup?.status === 'hit' ? lookup.code : '';
	}

	/** Cancel a run in progress and clear the status. */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this._status = 'idle';
	}

	/**
	 * Run the AI over the form's photos now, cancelling a run still going. Resolves when the
	 * answer is applied (or the run is cancelled or failed).
	 */
	async refresh(): Promise<void> {
		this.controller?.abort();
		this.controller = null;
		const files = this.photos.items.map((p) => p.file);
		if (files.length === 0) {
			this._status = 'idle';
			return;
		}
		const controller = new AbortController();
		this.controller = controller;
		this._photoCount = files.length;
		this._status = 'looking';
		try {
			const response = await vision.detect(files[0], {
				singleItem: true,
				quickAdd: true,
				additionalImages: files.slice(1),
				extraInstructions: this.lookupContext(),
				signal: controller.signal,
				timeout: AI_TIMEOUT_MS,
			});
			if (controller.signal.aborted) return;
			const item = response.items[0];
			if (!item) {
				this._status = 'nothing';
				return;
			}
			for (const [name, value] of answerFields(item)) this.form.fill(name, value, 'ai');
			this._status = 'filled';
			this.options.onAnswer?.(item);
		} catch {
			// A cancelled run is not a failure; the run that cancelled it owns the status.
			if (controller.signal.aborted) return;
			this._status = 'unavailable';
		} finally {
			if (this.controller === controller) this.controller = null;
		}
	}

	/** What the barcode lookup found, for the AI to confirm or correct from the photos. */
	private lookupContext(): string | undefined {
		const parts = [lookupContext(this.form.lookup), this.options.context?.()].filter(Boolean);
		return parts.length > 0 ? parts.join(' ') : undefined;
	}

	/**
	 * Run whenever a photo is added or removed. `enabled` is false while the form is saving or
	 * showing the confirmation: photos leaving then (uploaded) are no reason to look again.
	 * Returns the stop function.
	 */
	watch(enabled: () => boolean): () => void {
		this.settle();
		return $effect.root(() => {
			$effect(() => {
				const key = this.key();
				const lookup = this.lookupKey();
				const on = enabled();
				// A lookup that arrives after the photos is new context: look once more.
				const lookupArrived = lookup !== '' && lookup !== this.seenLookup && key !== '';
				this.seenLookup = lookup;
				if (key === this.seen && !lookupArrived) return;
				this.seen = key;
				untrack(() => {
					if (on) void this.refresh();
					else this.cancel();
				});
			});
			return () => this.cancel();
		});
	}
}
