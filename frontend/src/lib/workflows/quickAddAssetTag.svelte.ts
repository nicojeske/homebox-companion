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
 * The server keeps its own refusals, so an unreachable lookup never blocks. #119 (Print tag)
 * puts the reserved number in with `form.set('assetTag', n, 'printed')`; it needs none of this.
 */
import type { AssetHolders, HolderRef } from '$lib/api/entities';
import { ZONE_REFUSAL, assetIdNumber, formatAssetId } from '$lib/utils/assetId';
import { classifyEmptyAssetId } from '$lib/scan/rule';
import type { QuickAddForm } from './quickAddForm.svelte';

export type AssetTagNotice =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	| { kind: 'refused'; message: string };

export interface QuickAddAssetTagDeps {
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number, null while unset or unreadable. */
	nextTag(): Promise<number | null>;
	/** Tell the person what a scan replaced; `undo` puts the form back as it was. */
	notify(message: string, undo?: () => void): void;
}

export class QuickAddAssetTag {
	private _notice = $state<AssetTagNotice | null>(null);

	constructor(
		private readonly form: QuickAddForm,
		private readonly deps: QuickAddAssetTagDeps
	) {}

	/** Why the last entry did not go in (the block or the refusal under the field). */
	get notice(): AssetTagNotice | null {
		return this._notice;
	}

	clearNotice(): void {
		this._notice = null;
	}

	/** A number typed into the field (mouse): read it as a tag number, then the same rules. */
	async typed(text: string): Promise<boolean> {
		const trimmed = text.trim();
		if (!trimmed) {
			this._notice = null;
			this.form.set('assetTag', '', null);
			return true;
		}
		const n = assetIdNumber(trimmed);
		if (n <= 0) {
			this._notice = { kind: 'refused', message: `${trimmed} is not an asset tag number` };
			return false;
		}
		return this.enter(formatAssetId(n));
	}

	/** A tag number (`NNN-NNN`) from a scan or typing. True when the field now holds it. */
	async enter(assetId: string): Promise<boolean> {
		const before = this.form.field('assetTag').value.trim();
		if (before === assetId && this.form.moveFrom === null) {
			this._notice = null;
			return true;
		}
		const holder = await this.holder(assetId);
		const n = assetIdNumber(assetId);
		if (n >= 999_000) {
			this._notice = {
				kind: 'refused',
				message: holder ? ZONE_REFUSAL : `${assetId} is an automatic asset ID on nothing`,
			};
			return false;
		}
		if (holder) {
			this._notice = { kind: 'held', assetId, holder };
			return false;
		}
		if (classifyEmptyAssetId(assetId, await this.deps.nextTag()) === 'unprinted') {
			this._notice = { kind: 'refused', message: `No tag ${assetId} has been printed` };
			return false;
		}
		this._notice = null;
		this.apply(assetId, null, before);
		return true;
	}

	/** Move tag here: the blocked tag goes in the field and the move is recorded for Save. */
	moveHere(): void {
		const notice = this._notice;
		if (notice?.kind !== 'held') return;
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
