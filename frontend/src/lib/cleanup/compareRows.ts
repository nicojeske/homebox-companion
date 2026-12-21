/**
 * The rows of the Likely duplicate compare (spec #45), in the spec's order: Name, Location, Asset
 * ID, Barcode, Manufacturer, Model, Serial, Description, Notes, Tags, the custom fields, the loan
 * and Attachments (a count). Photos sit above them (the view draws those). Rows that carry a plain
 * value can be taken (`take`: the keep plan's field key); Asset ID, Tags and Attachments only
 * show, so a difference in them is highlighted but never marked.
 */
import type { ItemDetail } from '$lib/types';
import { BARCODE_FIELD } from '$lib/utils/companionFields';
import { isTagged } from '$lib/utils/assetId';
import { fieldOrder, planFields } from './keepPlan';

export interface CompareRow {
	key: string;
	label: string;
	/** The keep plan's field key when the value can be taken from another column. */
	take: boolean;
	text(item: ItemDetail): string;
}

const tagNames = (item: ItemDetail): string =>
	item.tags
		.map((t) => t.name)
		.sort((a, b) => a.localeCompare(b))
		.join(', ');

export function compareRows(items: ItemDetail[]): CompareRow[] {
	const planned = new Map(fieldOrder(items).map((r) => [r.key, r.label]));
	const field = (key: string, label?: string): CompareRow[] =>
		planned.has(key) || label
			? [
					{
						key,
						label: label ?? (planned.get(key) as string),
						take: true,
						text: (item) => planFields(item)[key]?.value.text ?? '',
					},
				]
			: [];
	const fixed = [
		'name',
		'location',
		'assetId',
		`field:${BARCODE_FIELD}`,
		'manufacturer',
		'modelNumber',
		'serialNumber',
		'description',
		'notes',
		'tags',
		'loan',
	];
	const custom = [...planned.keys()].filter((k) => k.startsWith('field:') && !fixed.includes(k));
	return [
		...field('name'),
		...field('location'),
		{
			key: 'assetId',
			label: 'Asset ID',
			take: false,
			text: (item) => (isTagged(item.assetId) ? (item.assetId as string) : ''),
		},
		...field(`field:${BARCODE_FIELD}`, BARCODE_FIELD),
		...field('manufacturer'),
		...field('modelNumber'),
		...field('serialNumber'),
		...field('description'),
		...field('notes'),
		{ key: 'tags', label: 'Tags', take: false, text: tagNames },
		...custom.flatMap((k) => field(k)),
		...field('loan'),
		{
			key: 'attachments',
			label: 'Attachments',
			take: false,
			text: (item) => String(item.attachments.length),
		},
	];
}
