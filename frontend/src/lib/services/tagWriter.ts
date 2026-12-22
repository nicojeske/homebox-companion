/**
 * One item's Add tag / Remove tag for the bulk runner (spec #44): skip the item when it already
 * is as asked (no service call), else write through the item state service, which keeps every
 * other Tag and field. A Tag here is a Homebox category, not an asset tag (the sticker).
 */
import { items } from '$lib/api/items';
import { recordRecentTags } from '$lib/utils/recentTags';
import { readThenWrite, type WriteOutcome } from './readThenWrite';

export type TagOp = 'add' | 'remove';
export interface TagRef {
	id: string;
	name: string;
}

export function changeTagOnItem(itemId: string, op: TagOp, tag: TagRef): Promise<WriteOutcome> {
	const skip = op === 'add' ? `already tagged ${tag.name}` : `no ${tag.name} tag`;
	return readThenWrite(
		itemId,
		(item) => {
			const carries = item.tags.some((t) => t.id === tag.id);
			if (carries === (op === 'add')) return { noop: skip };
			return {
				label: op === 'add' ? `tagged ${tag.name}` : `${tag.name} removed`,
				write: async () => {
					if (op === 'remove') return items.removeTag(item.id, tag.id);
					const added = await items.addTag(item.id, tag.id);
					recordRecentTags([tag]);
					return added;
				},
			};
		},
		skip
	);
}
