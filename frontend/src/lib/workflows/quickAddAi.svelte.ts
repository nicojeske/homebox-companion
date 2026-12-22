/**
 * The photo AI on the Quick-add form (spec #42, ticket #115): every time a photo is added or
 * removed, the AI looks at all the photos again (one call, the server's Quick-add path of
 * detect: one item, no duplicate matching) and its answer goes through the form's merge rule.
 * Empty fields fill with the AI chip; a differing value for a filled field (the AI's own
 * earlier answer included) only becomes an "AI: ... use" pill. A run still going when the next
 * one starts is cancelled; no photos, no call.
 *
 * Tags (#116) hook in through `onAnswer`, which gets the whole answer (`tag_ids`, `suggested_tags`).
 *
 * Tell the AI: the form's `aiNote` goes with every run as context, and `tell` asks `/correct`
 * with the photos, the fields and the note (one call shared with the photo runs: each cancels
 * the other). Its answer fills or replaces every field not typed; typed ones get a pill.
 */
import type { BarcodeLookup } from '$lib/api/barcode';
import { vision } from '$lib/api/vision';
import { tagStore } from '$lib/stores/tags.svelte';
import type { DetectedItem, MergeItem } from '$lib/types';
import type { TagLike } from '$lib/utils/tagMatch';
import { untrack } from 'svelte';
import type { FieldName, QuickAddForm } from './quickAddForm.svelte';
import type { QuickAddPhotos } from './quickAddPhotos.svelte';

/** Five photos with a product context can take a while; the default 60 s is too tight. */
const AI_TIMEOUT_MS = 120_000;

export type AiStatus = 'idle' | 'looking' | 'filled' | 'corrected' | 'nothing' | 'unavailable';

/** What Tell the AI did: 'split' is the host's (several items), 'cancelled' another run took over. */
export type TellResult = 'applied' | 'split' | 'nothing' | 'failed' | 'cancelled';

export interface TellOptions {
	/** Runs before the call (the shelf card syncs its photos). */
	before?: () => Promise<void>;
	/** Called with a one-item answer after the fields were filled (the card's custom fields). */
	applied?: (item: DetectedItem) => void;
	/**
	 * An answer of several items (the shelf card splits). Without it the call asks for one item
	 * and the first answer is used.
	 */
	several?: (items: DetectedItem[]) => Promise<void>;
}

export interface QuickAddAiOptions {
	/** Called with every answer (after the fields were filled): the seam for AI Tags (#116). */
	onAnswer?: (item: DetectedItem) => void | Promise<void>;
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
	/** The last run sent the note. */
	private _withNote = $state(false);
	private _telling = $state(false);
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

	/** Tell the AI's call is running. */
	get telling(): boolean {
		return this._telling;
	}

	/** The AI status line under the photos; null when there is nothing to say. */
	get statusText(): string | null {
		switch (this._status) {
			case 'looking': {
				const photos = `${this._photoCount} ${this._photoCount === 1 ? 'photo' : 'photos'}`;
				return `Looking at ${photos}${this._withNote ? ' with your note' : ''}…`;
			}
			case 'filled':
				return this._withNote
					? 'Filled empty fields · with your note'
					: 'Filled empty fields · another photo refines it';
			case 'corrected':
				return 'Updated from your note · another photo refines it';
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

	/** Start a call, cancelling the one still going (a photo run or Tell the AI). */
	private begin(): AbortController {
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		this._photoCount = this.photos.items.length;
		this._withNote = this.form.aiNote.trim() !== '';
		this._status = 'looking';
		return controller;
	}

	/**
	 * Tell the AI: `/correct` with the photos, the fields and the form's note. A one-item answer
	 * fills or replaces every field not typed (typed ones get a pill) and goes to `onAnswer`.
	 */
	async tell(options: TellOptions = {}): Promise<TellResult> {
		const note = this.form.aiNote.trim();
		if (this._telling || this.photos.items.length === 0 || !note) return 'failed';
		const controller = this.begin();
		this._telling = true;
		try {
			await options.before?.();
			if (controller.signal.aborted) return 'cancelled';
			const files = this.photos.items.map((p) => p.file);
			const response = await vision.correct(files, formItem(this.form), note, {
				signal: controller.signal,
				singleItem: !options.several,
			});
			if (controller.signal.aborted) return 'cancelled';
			const [first, ...more] = response.items;
			if (!first) {
				this._status = 'nothing';
				return 'nothing';
			}
			if (more.length > 0 && options.several) {
				this._status = 'idle';
				await options.several(response.items);
				return 'split';
			}
			for (const [name, value] of answerFields(first)) this.form.correct(name, value);
			this._status = 'corrected';
			await this.options.onAnswer?.(first);
			options.applied?.(first);
			return 'applied';
		} catch {
			if (controller.signal.aborted) return 'cancelled';
			this._status = 'unavailable';
			return 'failed';
		} finally {
			this._telling = false;
			if (this.controller === controller) this.controller = null;
		}
	}

	/**
	 * Run the AI over the form's photos now, cancelling a run still going. Resolves when the
	 * answer is applied (or the run is cancelled or failed).
	 */
	async refresh(): Promise<void> {
		const files = this.photos.items.map((p) => p.file);
		if (files.length === 0) {
			this.cancel();
			return;
		}
		const controller = this.begin();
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
				this._status = 'nothing';
				return;
			}
			for (const [name, value] of answerFields(item)) this.form.fill(name, value, 'ai');
			this._status = 'filled';
			void this.options.onAnswer?.(item);
		} catch {
			// A cancelled run is not a failure; the run that cancelled it owns the status.
			if (controller.signal.aborted) return;
			this._status = 'unavailable';
		} finally {
			if (this.controller === controller) this.controller = null;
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
