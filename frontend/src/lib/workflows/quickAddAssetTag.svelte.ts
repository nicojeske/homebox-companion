/**
 * The Asset tag field's rules (spec #42, ticket #118). A scanned tag (touch) and a typed number
 * (mouse) go through the same `enter`:
 *
 * - a **spare** tag (on nothing, in the tag range, below the Next tag number) sets the field
 *   with chip Scan; a replacement says "Asset tag: old → new" with Undo;
 * - a tag **already held** is blocked (`notice` kind `held`) until Move tag here records the
 *   move on the form; nothing changes on the old holder before Save;
 * - 999-000 and up, or at or above the Next tag number, is refused (`notice` kind `refused`,
 *   Scanning everywhere's wording) and the field stays as it was.
 *
 * What is typed waits in `typing` until `commitTyped` reads it: on Enter, on leaving the field, and
 * by whoever writes the form (Save, a shelf card's `finish`). A tapped button leaves the field
 * focused, so a write must never count on the field's blur (#213 G4).
 *
 * `check` says which of these a tag is, `take` acts on it. A check still running when another tag
 * is entered or a new item starts (`cancel`) is dropped.
 *
 * The server keeps its own refusals, so an unreachable lookup never blocks. #119 (Print tag)
 * puts the reserved number in with `form.set('assetTag', n, 'printed')`; it needs none of this.
 */
import type { AssetHolders, HolderRef } from '$lib/api/entities';
import {
	AUTOMATIC_ZONE_START,
	ZONE_REFUSAL,
	assetIdNumber,
	formatAssetId,
} from '$lib/utils/assetId';
import { classifyEmptyAssetId, unprintedTagMessage } from '$lib/scan/rule';
import type { QuickAddForm } from './quickAddForm.svelte';

export type AssetTagNotice =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	| { kind: 'refused'; message: string };

export interface QuickAddAssetTagDeps {
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number, null while unset or unreadable. */
	nextTag(): Promise<number | null>;
	/** Another tile or card of the shelf session holds it, as words ("card 4"); null otherwise. */
	heldInSession?(assetId: string): string | null;
	/** Tell the person what a scan replaced; `undo` puts the form back as it was. */
	notify(message: string, undo?: () => void): void;
}

export class QuickAddAssetTag {
	private _notice = $state<AssetTagNotice | null>(null);
	/** The newest entry: an older one's answer is dropped. */
	private run = 0;
	/** A typed entry ended in a notice that no Save has stopped at yet. */
	private unsaid = false;
	private _typing = $state<string | null>(null);
	/** The text `commitTyped` is reading. */
	private committing: string | null = null;
	/** The typed number being checked. */
	private _checking: string | null = null;

	constructor(
		private readonly form: QuickAddForm,
		private readonly deps: QuickAddAssetTagDeps
	) {}

	/** Why the last entry did not go in (the block or the refusal under the field). */
	get notice(): AssetTagNotice | null {
		return this._notice;
	}

	/** What is being typed until it is read; null when the form's value shows. */
	get typing(): string | null {
		return this._typing;
	}

	type(text: string): void {
		this._typing = text;
	}

	/** Read what was typed, if anything; `whenTagsSettled` waits for it from here on. */
	async commitTyped(): Promise<void> {
		const text = this._typing;
		if (text === null || text === this.committing) return;
		this.committing = text;
		await this.typed(text);
		if (this.committing === text) this.committing = null;
		if (this._typing === text) this._typing = null;
	}

	/** Remove tag, or a tag from elsewhere takes the field: what is typed goes unread. */
	dropTyped(): void {
		this._typing = null;
		this.committing = null;
	}

	/** The typed number still being checked. */
	get checking(): string | null {
		return this._checking;
	}

	/**
	 * The notice a typed entry ended in, once: whoever writes the item stops (or says it) instead of
	 * silently leaving the tag off. Asked again, it is null: the person has seen it.
	 */
	takeUnsaid(): AssetTagNotice | null {
		const notice = this.unsaid ? this._notice : null;
		this.unsaid = false;
		return notice;
	}

	clearNotice(): void {
		this._notice = null;
	}

	/** A new item: the notice goes and a check still running is dropped. */
	cancel(): void {
		this.run++;
		this.dropTyped();
		this._notice = null;
	}

	/** A number typed into the field (mouse): read it as a tag number, then the same rules. */
	async typed(text: string): Promise<boolean> {
		const trimmed = text.trim();
		if (!trimmed) {
			this.run++;
			this._notice = null;
			this._checking = null;
			this.form.set('assetTag', '', null);
			return true;
		}
		const n = assetIdNumber(trimmed);
		// Save waits for this entry (`whenTagsSettled`), so a tap on it right after typing keeps the tag.
		if (n <= 0) {
			this._notice = { kind: 'refused', message: `${trimmed} is not an asset tag number` };
			this.unsaid = true;
			return false;
		}
		const assetId = formatAssetId(n);
		this._checking = assetId;
		return this.form.holdSave(
			this.enter(assetId).then((taken) => {
				if (this._checking === assetId) this._checking = null;
				if (!taken && this._notice) this.unsaid = true;
				return taken;
			})
		);
	}

	/** A tag number (`NNN-NNN`) from a scan or typing. True when the field now holds it. */
	async enter(assetId: string): Promise<boolean> {
		const before = this.form.field('assetTag').value.trim();
		if (before === assetId && this.form.moveFrom === null) {
			this._notice = null;
			return true;
		}
		const run = ++this.run;
		const notice = await this.check(assetId);
		return run === this.run && this.take(assetId, notice);
	}

	/** Why the tag cannot go on a new item (held or refused); null for a spare tag. */
	async check(assetId: string): Promise<AssetTagNotice | null> {
		const place = this.deps.heldInSession?.(assetId);
		if (place) return { kind: 'refused', message: `Already on ${place}` };
		const holder = await this.holder(assetId);
		if (assetIdNumber(assetId) >= AUTOMATIC_ZONE_START) {
			return {
				kind: 'refused',
				message: holder ? ZONE_REFUSAL : `${assetId} is an automatic asset ID on nothing`,
			};
		}
		if (holder) return { kind: 'held', assetId, holder };
		return classifyEmptyAssetId(assetId, await this.deps.nextTag()) === 'unprinted'
			? { kind: 'refused', message: unprintedTagMessage(assetId) }
			: null;
	}

	/** A checked tag: a spare one goes in the field, another shows its notice. True when it is in. */
	take(assetId: string, notice: AssetTagNotice | null): boolean {
		this.run++;
		this._notice = notice;
		if (notice) return false;
		this.dropTyped();
		const before = this.form.field('assetTag').value.trim();
		if (before !== assetId || this.form.moveFrom !== null) this.apply(assetId, null, before);
		return true;
	}

	/** Move tag here: the blocked tag goes in the field and the move is recorded for Save. */
	moveHere(): void {
		const notice = this._notice;
		if (notice?.kind !== 'held') return;
		this.dropTyped();
		this.apply(notice.assetId, notice.holder, this.form.field('assetTag').value.trim());
		this._notice = null;
	}

	private apply(assetId: string, from: HolderRef | null, before: string): void {
		const snapshot = this.form.snapshot();
		this.form.set('assetTag', assetId, 'scan');
		this.form.setMoveFrom(from);
		if (before && before !== assetId) {
			this.deps.notify(`Asset tag: ${before} → ${assetId}`, () => this.form.restore(snapshot));
		}
	}

	private async holder(assetId: string): Promise<HolderRef | null> {
		try {
			const [first] = (await this.deps.holdersOf(assetId)).holders;
			return first ? { id: first.id, name: first.name, isLocation: first.isLocation } : null;
		} catch {
			return null;
		}
	}
}
