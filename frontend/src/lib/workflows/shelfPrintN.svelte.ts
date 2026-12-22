/**
 * Print n on Review (spec #46, #179): the bulk Print tags runner (rows of two, a spare partner,
 * Resume / Stop here, Reprint last, the 100-tag cap) as a second instance. Its write sets the
 * number on the card instead of the item: Homebox learns it at Submit all, and a card of an
 * unsent row stays untagged.
 */
import { setCardNumber } from '$lib/shelf/printN';
import { BulkPrintTagsService } from './bulkPrintTags.svelte';
import { printerSettings } from './printerSettings.svelte';
import { shelfSession } from './shelfSession.svelte';
import { tagPrint } from './tagPrint.svelte';

export const shelfPrintN = new BulkPrintTagsService({
	tagPrint,
	settings: {
		reserve: (count) => printerSettings.reserve(count),
		get printDisabledReason() {
			return printerSettings.printDisabledReason;
		},
	},
	writeAssetId: (cardId, assetId) => {
		shelfSession.update((record) => void setCardNumber(record, cardId, assetId));
		return Promise.resolve();
	},
	// Nothing was written to Homebox: nothing to refresh.
	afterWrites: () => {},
});
