/**
 * "Same thing" on Review (spec #46, #178): card B (the later one) is the same thing as card A.
 * `mergeInto` adds B's photos to A, fills A's empty fields from B and moves B's tag number onto A
 * when A has none, and returns what it added; `undoMerge` takes exactly that away again (a field
 * or tag A has been edited since is left alone). Plain functions over the session record.
 */
import type {
	ShelfCardMerge,
	ShelfCardRecord,
	ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { FIELD_NAMES, type FieldName } from '$lib/workflows/quickAddForm.svelte';

/** Fields B can fill on A; the quantity stays A's and the tag number moves as a whole. */
const FILLED: readonly FieldName[] = FIELD_NAMES.filter(
	(n) => n !== 'quantity' && n !== 'assetTag'
);

const cardOf = (record: ShelfSessionRecord, id: string): ShelfCardRecord | undefined =>
	record.cards.find((c) => c.id === id);

export function mergeInto(
	record: ShelfSessionRecord,
	earlierId: string,
	laterId: string
): ShelfCardMerge | null {
	const a = cardOf(record, earlierId);
	const b = cardOf(record, laterId);
	if (!a || !b) return null;
	const merged: ShelfCardMerge = { photoIds: [], fields: [], tag: null };

	for (const id of b.photoIds) {
		if (a.photoIds.includes(id)) continue;
		a.photoIds.push(id);
		merged.photoIds.push(id);
	}
	for (const name of FILLED) {
		const from = b.form.fields[name];
		const to = a.form.fields[name];
		if (!from?.value.trim() || !to || to.value.trim()) continue;
		a.form.fields[name] = { value: from.value, source: from.source, pills: [] };
		merged.fields.push({ name, value: from.value });
	}
	const tag = b.form.fields.assetTag;
	if (!tag || !a.form.fields.assetTag) return merged;
	if (tag.value.trim() && !a.form.fields.assetTag.value.trim()) {
		a.form.fields.assetTag = { value: tag.value, source: tag.source, pills: [] };
		a.form.moveFrom = b.form.moveFrom ?? null;
		merged.tag = tag.value;
	}
	return merged;
}

export function undoMerge(
	record: ShelfSessionRecord,
	earlierId: string,
	merged: ShelfCardMerge
): void {
	const a = cardOf(record, earlierId);
	if (!a) return;
	a.photoIds = a.photoIds.filter((id) => !merged.photoIds.includes(id));
	for (const { name, value } of merged.fields) {
		const field = a.form.fields[name as FieldName];
		if (field?.value === value)
			a.form.fields[name as FieldName] = { value: '', source: null, pills: [] };
	}
	if (merged.tag !== null && a.form.fields.assetTag.value === merged.tag) {
		a.form.fields.assetTag = { value: '', source: null, pills: [] };
		a.form.moveFrom = null;
	}
}
