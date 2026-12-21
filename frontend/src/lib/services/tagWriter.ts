/**
 * One item's Add tag / Remove tag for the bulk runner (spec #44): read the item, skip it when it
 * already is as asked (no service call), else write through the item state service, which keeps
 * every other Tag and field and answers with the snapshot batch Undo writes back. Never throws.
 */
import { items } from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import type { ItemDetail } from '$lib/types';
import type { WriteOutcome } from './destinationWriter';

export type TagOp = 'add' | 'remove';
export interface TagRef {
	id: string;
	name: string;
}

const reasonOf = (error: unknown) =>
	error instanceof Error ? error.message : 'Something went wrong';

export async function tagItem(itemId: string, op: TagOp, tag: TagRef): Promise<WriteOutcome> {
	let item: ItemDetail;
	try {
		item = await items.get(itemId);
	} catch (error) {
		return { kind: 'failed', reason: reasonOf(error) };
	}
	const shown = { name: item.name, photoId: item.thumbnailId };
	const carries = item.tags.some((t) => t.id === tag.id);
	const skip = op === 'add' ? `already tagged ${tag.name}` : `no ${tag.name} tag`;
	if (carries === (op === 'add')) return { kind: 'noop', label: skip, ...shown };
	try {
		const result = await (op === 'add'
			? items.addTag(item.id, tag.id)
			: items.removeTag(item.id, tag.id));
		return {
			kind: 'done',
			label: op === 'add' ? `tagged ${tag.name}` : `${tag.name} removed`,
			snapshot: result.undo,
			state: result.state,
			...shown,
		};
	} catch (error) {
		if (error instanceof ApiError && error.status === 409) {
			return { kind: 'noop', label: skip, ...shown };
		}
		return { kind: 'failed', reason: reasonOf(error) };
	}
}
