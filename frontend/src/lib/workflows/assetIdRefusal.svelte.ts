/**
 * AssetIdRefusalCheck - the inline refusal under an Asset ID field (ADR 0002).
 *
 * The automatic zone is decided at once; a number held by another item or location takes a
 * (debounced) ask of the server's `/items/asset-id-check`, the same rule item create and update
 * enforce. An unreachable check never blocks typing: the server refuses the write anyway. One per
 * field; `dispose` when the field goes.
 */

import type { HolderRef } from '$lib/api/entities';
import { items as itemsApi } from '$lib/api/items';
import { assetIdNumber, zoneRefusal } from '$lib/utils/assetId';

/** How long typing must pause before the server is asked. */
const CHECK_DELAY_MS = 400;

export type AssetIdHolder = HolderRef;

export interface AssetIdRefusal {
	message: string;
	/** Who holds the number, when that is why; null for the automatic zone. */
	holder: AssetIdHolder | null;
}

export class AssetIdRefusalCheck {
	/** Why the current value may not be written; null when it may (or is still being asked). */
	refusal = $state<AssetIdRefusal | null>(null);

	#timer: ReturnType<typeof setTimeout> | null = null;
	#controller: AbortController | null = null;

	/** Check `value`; `excludeId` is the item being edited, so its own Asset ID is fine. */
	check(value: string | null, excludeId?: string): void {
		this.dispose();
		const zone = zoneRefusal(value);
		if (zone) {
			this.refusal = { message: zone, holder: null };
			return;
		}
		if (!value || assetIdNumber(value) <= 0) {
			this.refusal = null;
			return;
		}
		const controller = new AbortController();
		this.#controller = controller;
		this.#timer = setTimeout(async () => {
			try {
				const answer = await itemsApi.checkAssetId(value, excludeId, controller.signal);
				if (!controller.signal.aborted) {
					this.refusal = answer.ok ? null : { message: answer.message, holder: answer.holder };
				}
			} catch {
				if (!controller.signal.aborted) this.refusal = null;
			}
		}, CHECK_DELAY_MS);
	}

	/**
	 * Check `value` now, without the typing pause (a scanned number): sets and returns the
	 * refusal (null when the number may be written or the check is unreachable). Not cancelled
	 * by the field's own `check` of the same value that follows.
	 */
	async checkNow(value: string | null, excludeId?: string): Promise<AssetIdRefusal | null> {
		const zone = zoneRefusal(value);
		if (zone) return (this.refusal = { message: zone, holder: null });
		if (!value || assetIdNumber(value) <= 0) return (this.refusal = null);
		try {
			const answer = await itemsApi.checkAssetId(value, excludeId);
			return (this.refusal = answer.ok ? null : { message: answer.message, holder: answer.holder });
		} catch {
			return null;
		}
	}

	/** Stop a pending ask. */
	dispose(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#controller?.abort();
		this.#timer = null;
		this.#controller = null;
	}
}
