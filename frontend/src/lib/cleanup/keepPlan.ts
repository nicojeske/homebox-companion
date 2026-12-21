/**
 * The keep plan of a Likely duplicate group (spec #45): which item stays, what it gets from the
 * others and what is lost, as a plain value. The Keep summary draws it (`KeepSummary.svelte`) and
 * the Keep write (#158) sends it; nothing here reads the screen or the server.
 *
 * Rules: every field empty on the kept item gets the first non-empty value of the other columns,
 * left to right (custom fields too; the three loan fields move together); a taken value replaces
 * the kept item's; Tags are the union; every attachment of a deleted item is added; the asset ID
 * is the one Tagged number, or the one picked when several are Tagged; every differing value that
 * was neither filled nor taken is dropped.
 */
import type { ItemDetail, ItemTagRef } from '$lib/types';
import {
	BARCODE_FIELD,
	DUE_BACK_FIELD,
	LENT_SINCE_FIELD,
	LENT_TO_FIELD,
	STATE_FIELDS,
} from '$lib/utils/companionFields';
import { isTagged } from '$lib/utils/assetId';

/** One comparable value of an item. `raw` is what a write needs when it is not the text. */
export interface PlanValue {
	text: string;
	/** A location's id, or the loan's three custom fields by name. */
	raw?: string | Record<string, string>;
}

export interface PlanField {
	key: string;
	label: string;
	value: PlanValue;
}

/** A value that moves onto the kept item (filled when it was empty, taken when marked). */
export interface FieldMove {
	key: string;
	label: string;
	fromId: string;
	value: string;
	raw?: string | Record<string, string>;
}

export interface DroppedValue {
	key: string;
	label: string;
	/** The deleted item the value is lost with. */
	fromId: string;
	value: string;
}

export interface AttachmentCopy {
	fromId: string;
	attachmentId: string;
	title: string;
}

export interface AssetChoice {
	itemId: string;
	assetId: string;
}

/** `none`: nobody is Tagged. `one`: this number stays. `choose`: several are Tagged, pick one. */
export type AssetPlan =
	| { status: 'none'; spare: string[] }
	| { status: 'one'; assetId: string; fromId: string; spare: string[] }
	| { status: 'choose'; options: AssetChoice[]; spare: string[] };

export interface KeepPlan {
	keptId: string;
	/** The others, in column order. */
	deleteIds: string[];
	fills: FieldMove[];
	takes: FieldMove[];
	addTags: ItemTagRef[];
	attachments: AttachmentCopy[];
	assetId: AssetPlan;
	dropped: DroppedValue[];
}

export interface KeepChoices {
	/** Field key -> the item whose value replaces the kept item's. */
	takes?: Record<string, string>;
	/** The item whose asset ID stays when several are Tagged. */
	assetFrom?: string;
}

const LOAN = 'loan';
/** The rows of the compare in order; custom fields follow. */
const BASIC: [string, string, (item: ItemDetail) => string | null | undefined][] = [
	['name', 'Name', (i) => i.name],
	['location', 'Location', (i) => i.parent?.name],
	['manufacturer', 'Manufacturer', (i) => i.manufacturer],
	['modelNumber', 'Model', (i) => i.modelNumber],
	['serialNumber', 'Serial', (i) => i.serialNumber],
	['description', 'Description', (i) => i.description],
	['notes', 'Notes', (i) => i.notes],
];

function customValue(item: ItemDetail, name: string): string {
	return item.fields.find((f) => f.name === name)?.textValue?.trim() ?? '';
}

/** The comparable fields of an item by key, empty ones left out. Order: `fieldOrder`. */
export function planFields(item: ItemDetail): Record<string, PlanField> {
	const out: Record<string, PlanField> = {};
	const put = (key: string, label: string, value: PlanValue): void => {
		if (value.text.trim()) out[key] = { key, label, value };
	};
	for (const [key, label, read] of BASIC) {
		const text = (read(item) ?? '').trim();
		put(key, label, key === 'location' ? { text, raw: item.parent?.id } : { text });
	}
	const barcode = customValue(item, BARCODE_FIELD);
	put(`field:${BARCODE_FIELD}`, BARCODE_FIELD, { text: barcode });
	const lentTo = customValue(item, LENT_TO_FIELD);
	if (lentTo) {
		const since = customValue(item, LENT_SINCE_FIELD);
		const due = customValue(item, DUE_BACK_FIELD);
		const raw: Record<string, string> = { [LENT_TO_FIELD]: lentTo };
		if (since) raw[LENT_SINCE_FIELD] = since;
		if (due) raw[DUE_BACK_FIELD] = due;
		const text = [lentTo, since && `since ${since}`, due && `due back ${due}`]
			.filter(Boolean)
			.join(', ');
		put(LOAN, 'Loan', { text, raw });
	}
	for (const f of item.fields) {
		if (f.name === BARCODE_FIELD || STATE_FIELDS.includes(f.name)) continue;
		put(`field:${f.name}`, f.name, { text: f.textValue?.trim() ?? '' });
	}
	return out;
}

/** The compare's rows for these items: every key any of them has, in display order. */
export function fieldOrder(items: ItemDetail[]): { key: string; label: string }[] {
	const found = new Map<string, string>();
	const all = items.map(planFields);
	const keys = [
		...BASIC.map(([k]) => k),
		`field:${BARCODE_FIELD}`,
		LOAN,
		...items.flatMap((i) => i.fields.map((f) => `field:${f.name}`)),
	];
	for (const key of keys) {
		for (const fields of all) {
			if (fields[key]) found.set(key, fields[key].label);
		}
	}
	// A row that every item leaves empty is not worth a line; the basic ones always are.
	return [
		...BASIC.map(([key, label]) => ({ key, label })),
		...[`field:${BARCODE_FIELD}`, LOAN, ...keys.filter((k) => k.startsWith('field:'))]
			.filter((k, i, all) => all.indexOf(k) === i && found.has(k))
			.map((key) => ({ key, label: found.get(key) as string })),
	];
}

const same = (a: PlanValue, b: PlanValue): boolean =>
	a.text === b.text && JSON.stringify(a.raw) === JSON.stringify(b.raw);

function move(field: PlanField, fromId: string): FieldMove {
	return {
		key: field.key,
		label: field.label,
		fromId,
		value: field.value.text,
		...(field.value.raw === undefined ? {} : { raw: field.value.raw }),
	};
}

function assetPlan(items: ItemDetail[], assetFrom?: string): AssetPlan {
	const tagged = items.filter((i) => isTagged(i.assetId));
	if (tagged.length === 0) return { status: 'none', spare: [] };
	const options = tagged.map((i) => ({ itemId: i.id, assetId: i.assetId as string }));
	const picked = tagged.length === 1 ? tagged[0] : tagged.find((i) => i.id === assetFrom);
	if (!picked) return { status: 'choose', options, spare: [] };
	return {
		status: 'one',
		assetId: picked.assetId as string,
		fromId: picked.id,
		spare: tagged.filter((i) => i !== picked).map((i) => i.assetId as string),
	};
}

/** Compute the plan of keeping `keptId` among `items` (the columns, left to right). */
export function keepPlan(items: ItemDetail[], keptId: string, choices: KeepChoices = {}): KeepPlan {
	const kept = items.find((i) => i.id === keptId);
	if (!kept) throw new Error(`Item ${keptId} is not in the group`);
	const others = items.filter((i) => i.id !== keptId);
	const keptFields = planFields(kept);
	const otherFields = new Map(others.map((i) => [i.id, planFields(i)]));
	const order = fieldOrder(items);

	const fills: FieldMove[] = [];
	const takes: FieldMove[] = [];
	const dropped: DroppedValue[] = [];
	for (const { key } of order) {
		const wanted = choices.takes?.[key];
		const source = wanted ? otherFields.get(wanted)?.[key] : undefined;
		let usedFrom: string | null = null;
		let final = keptFields[key]?.value;
		if (source && wanted && (!final || !same(final, source.value))) {
			takes.push(move(source, wanted));
			// The kept item's own value is replaced: lost, so it is listed too.
			if (final) {
				dropped.push({ key, label: source.label, fromId: keptId, value: final.text });
			}
			usedFrom = wanted;
			final = source.value;
		} else if (!final) {
			const donor = others.find((o) => otherFields.get(o.id)?.[key]);
			const field = donor && otherFields.get(donor.id)?.[key];
			if (donor && field) {
				fills.push(move(field, donor.id));
				usedFrom = donor.id;
				final = field.value;
			}
		}
		for (const other of others) {
			const field = otherFields.get(other.id)?.[key];
			if (!field || other.id === usedFrom || (final && same(final, field.value))) continue;
			dropped.push({ key, label: field.label, fromId: other.id, value: field.value.text });
		}
	}

	const keptTags = new Set(kept.tags.map((t) => t.id));
	const addTags: ItemTagRef[] = [];
	for (const tag of others.flatMap((o) => o.tags)) {
		if (keptTags.has(tag.id)) continue;
		keptTags.add(tag.id);
		addTags.push(tag);
	}

	return {
		keptId,
		deleteIds: others.map((o) => o.id),
		fills,
		takes,
		addTags,
		attachments: others.flatMap((o) =>
			o.attachments.map((a) => ({ fromId: o.id, attachmentId: a.id, title: a.title }))
		),
		assetId: assetPlan(items, choices.assetFrom),
		dropped,
	};
}
