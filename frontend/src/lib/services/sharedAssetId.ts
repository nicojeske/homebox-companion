/**
 * Fixing a Shared asset ID (spec #45): Tag is on this one and On none of them. One call clears the
 * other holders' asset IDs (items and locations alike, on the server), then the screens read again
 * and a toast offers Undo, which posts what was cleared back. Cleanup's group pane, One at a time
 * and the item page's Needs a look row all go through here.
 */
import { cleanup, type ClearedHolder } from '$lib/api/cleanup';
import { refreshAfterItemWrite } from './itemStateChange';
import { refreshAfterLocationWrite } from './locationWrite';
import { undoableToast } from './undoableToast';

export interface SharedAssetIdDeps {
	fix(
		assetId: string,
		carrierId: string | null
	): Promise<{ assetId: string; cleared: ClearedHolder[] }>;
	restore(list: { id: string; assetId: number }[]): Promise<unknown>;
	refreshItems(): void;
	refreshLocations(): Promise<unknown>;
	undoToast(message: string, undo: { run: () => Promise<unknown>; undone: string }): unknown;
}

const defaultDeps: SharedAssetIdDeps = {
	fix: (assetId, carrierId) => cleanup.sharedAssetId.fix(assetId, carrierId),
	restore: (list) => cleanup.sharedAssetId.restore(list),
	refreshItems: refreshAfterItemWrite,
	refreshLocations: refreshAfterLocationWrite,
	undoToast: undoableToast,
};

export class SharedAssetIdFixer {
	constructor(private deps: SharedAssetIdDeps = defaultDeps) {}

	/** `carrier` keeps the number (null: it goes off every holder). Throws, nothing changed, when refused. */
	async fix(assetId: string, carrier: { id: string; name: string } | null): Promise<void> {
		const { cleared } = await this.deps.fix(assetId, carrier?.id ?? null);
		await this.#refresh();
		const list = cleared.map((c) => ({ id: c.id, assetId: c.assetId }));
		this.deps.undoToast(
			carrier ? `${assetId} stays on ${carrier.name}` : `${assetId} cleared from every holder`,
			{
				run: async () => {
					await this.deps.restore(list);
					await this.#refresh();
				},
				undone: `${assetId} is shared again`,
			}
		);
	}

	async #refresh(): Promise<void> {
		this.deps.refreshItems();
		await this.deps.refreshLocations();
	}
}

export const sharedAssetIdFixer = new SharedAssetIdFixer();
