/**
 * Tag the item that is up from a spare tag: its number becomes the item's Asset ID. The write
 * is the item page's own (`PUT /items/{id}`, which refuses a held or automatic-zone number);
 * the screens re-read afterwards, so the item leaves Not tagged at once. Used by the Not tagged
 * fix; Room walk reuses it.
 */
import { items } from '$lib/api/items';
import { refreshAfterItemWrite } from './itemStateChange';

export async function tagWithSpare(itemId: string, assetId: string): Promise<void> {
	await items.update(itemId, { assetId });
	refreshAfterItemWrite();
}
