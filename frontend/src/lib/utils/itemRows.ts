/**
 * The item page's inline-editable rows (spec #40, Item page > Details): which fields an item
 * shows, in what order, and what typing into one of them writes.
 *
 * Every row is keyed by a string: the ItemDetail property (`name`, `description`, `quantity`,
 * `manufacturer`, `modelNumber`, `serialNumber`, `purchasePrice`, `purchaseFrom`, `notes`,
 * `insured`, `assetId`) or `field:<custom field name>`. `rowChange` turns the text in a row's
 * input into the partial update for `PUT /items/{id}` (the server's GET-merge-PUT), refuses
 * what can't be written, and reports when nothing changed.
 */
import type { ItemUpdateData } from '$lib/api/items';
import type { ItemDetail } from '$lib/types';
import { BARCODE_FIELD, STATE_FIELDS } from './companionFields';
import { parseScannedCode } from './scanCode';

/** How a row is edited and parsed. */
export type RowKind =
	| 'text'
	| 'multiline'
	| 'quantity'
	| 'price'
	| 'insured'
	| 'barcode'
	| 'custom'
	/** A number custom field, shown and typed as text ("18"). */
	| 'number'
	/** A boolean custom field, as Yes / No. */
	| 'yesNo'
	| 'assetId';

export interface ItemRow {
	key: string;
	label: string;
	kind: RowKind;
	/** The current value as the row shows it and its input starts with; '' when empty. */
	value: string;
	filled: boolean;
}

export type RowChange =
	| { kind: 'unchanged' }
	| { kind: 'invalid'; error: string }
	| { kind: 'write'; update: ItemUpdateData };

/** The key of a custom field's row. */
export function fieldKey(name: string): string {
	return `field:${name}`;
}

type PlainKey = 'name' | 'description' | 'manufacturer' | 'modelNumber' | 'serialNumber';
type NullableKey = 'manufacturer' | 'modelNumber' | 'serialNumber' | 'purchaseFrom' | 'notes';

/** The built-in rows in the order the Details show them (Barcode and custom fields follow). */
const BUILT_IN: { key: keyof ItemDetail; label: string; kind: RowKind }[] = [
	{ key: 'description', label: 'Description', kind: 'multiline' },
	{ key: 'quantity', label: 'Quantity', kind: 'quantity' },
	{ key: 'manufacturer', label: 'Manufacturer', kind: 'text' },
	{ key: 'modelNumber', label: 'Model', kind: 'text' },
	{ key: 'serialNumber', label: 'Serial', kind: 'text' },
	{ key: 'purchasePrice', label: 'Price', kind: 'price' },
	{ key: 'purchaseFrom', label: 'Purchased from', kind: 'text' },
	{ key: 'notes', label: 'Notes', kind: 'multiline' },
	{ key: 'insured', label: 'Insured', kind: 'insured' },
];

function make(key: string, label: string, kind: RowKind, value: string): ItemRow {
	return { key, label, kind, value, filled: value !== '' };
}

function builtInValue(item: ItemDetail, key: keyof ItemDetail): string {
	if (key === 'purchasePrice') {
		// Homebox keeps 0 for "no price".
		return item.purchasePrice ? item.purchasePrice.toFixed(2) : '';
	}
	if (key === 'insured') return item.insured ? 'Yes' : '';
	if (key === 'quantity') return String(item.quantity);
	const value = item[key];
	return typeof value === 'string' ? value.trim() : '';
}

/** The row kind of a custom field by its Homebox type: every type shows as text. */
function customKind(type: string): RowKind {
	if (type === 'number') return 'number';
	if (type === 'boolean') return 'yesNo';
	return 'custom';
}

/**
 * The item's custom fields by name, without the state fields. The server sends every type's
 * value as text (`textValue`: "18", "Yes" / "No").
 */
function customFields(item: ItemDetail): Map<string, { kind: RowKind; value: string }> {
	const fields = new Map<string, { kind: RowKind; value: string }>();
	for (const field of item.fields) {
		if (STATE_FIELDS.includes(field.name)) continue;
		fields.set(field.name, { kind: customKind(field.type), value: field.textValue?.trim() ?? '' });
	}
	return fields;
}

/**
 * Every Details row of the item, filled and empty, in order: the built-in fields, `Barcode`,
 * the item's other custom fields (any type, as text), then `knownFields` (the app's custom field
 * definitions) the item doesn't have yet. State fields are never rows.
 */
export function detailRows(item: ItemDetail, knownFields: readonly string[] = []): ItemRow[] {
	const rows = BUILT_IN.map(({ key, label, kind }) =>
		make(key, label, kind, builtInValue(item, key))
	);
	const fields = customFields(item);
	rows.push(
		make(fieldKey(BARCODE_FIELD), BARCODE_FIELD, 'barcode', fields.get(BARCODE_FIELD)?.value ?? '')
	);
	const names = [...fields.keys(), ...knownFields.filter((name) => !fields.has(name))];
	for (const name of names) {
		if (name === BARCODE_FIELD || STATE_FIELDS.includes(name)) continue;
		const field = fields.get(name);
		rows.push(make(fieldKey(name), name, field?.kind ?? 'custom', field?.value ?? ''));
	}
	return rows;
}

/** One row by key: a Details row, or the card's `name` or the tag row's `assetId`. */
export function itemRow(
	item: ItemDetail,
	key: string,
	knownFields: readonly string[] = []
): ItemRow | null {
	if (key === 'name') return make('name', 'Name', 'text', item.name);
	if (key === 'assetId') return make('assetId', 'Asset ID', 'assetId', item.assetId ?? '');
	return detailRows(item, knownFields).find((row) => row.key === key) ?? null;
}

function invalid(error: string): RowChange {
	return { kind: 'invalid', error };
}

function write(update: ItemUpdateData): RowChange {
	return { kind: 'write', update };
}

/** A typed number ("3,5" too); undefined when it is not one. */
function parseNumber(text: string): number | undefined {
	const number = Number(text.replace(',', '.'));
	return text !== '' && Number.isFinite(number) ? number : undefined;
}

function parsePrice(text: string): number | null | undefined {
	if (text === '') return null;
	const price = parseNumber(text);
	return price !== undefined && price >= 0 ? price : undefined;
}

/** What saving `input` in `row` writes, or why it can't be saved. */
export function rowChange(row: ItemRow, input: string): RowChange {
	const text = input.trim();
	switch (row.kind) {
		case 'quantity': {
			if (!/^\d+$/.test(text)) return invalid('Enter a whole number, like 2.');
			const quantity = Number(text);
			return quantity === Number(row.value) ? { kind: 'unchanged' } : write({ quantity });
		}
		case 'price': {
			const price = parsePrice(text);
			if (price === undefined) return invalid('Enter a price, like 12.50.');
			const current = row.value === '' ? null : Number(row.value);
			return price === current ? { kind: 'unchanged' } : write({ purchasePrice: price });
		}
		case 'insured': {
			const insured = text === 'Yes';
			return insured === (row.value === 'Yes') ? { kind: 'unchanged' } : write({ insured });
		}
		case 'barcode': {
			if (text === '')
				return row.value === ''
					? { kind: 'unchanged' }
					: write({ fields: { [BARCODE_FIELD]: null } });
			const code = parseScannedCode(text);
			if (code.kind !== 'barcode') {
				return invalid('Not a product barcode: enter the EAN-13, EAN-8 or UPC digits.');
			}
			return code.gtin === row.value
				? { kind: 'unchanged' }
				: write({ fields: { [BARCODE_FIELD]: code.gtin } });
		}
		case 'custom':
		case 'yesNo': {
			if (text === row.value) return { kind: 'unchanged' };
			return write({ fields: { [row.label]: text === '' ? null : text } });
		}
		case 'number': {
			if (text === '') return write({ fields: { [row.label]: null } });
			const number = parseNumber(text);
			// Homebox keeps a number field as an integer.
			if (number === undefined || !Number.isInteger(number)) {
				return invalid('Enter a whole number, like 12.');
			}
			return number === parseNumber(row.value)
				? { kind: 'unchanged' }
				: write({ fields: { [row.label]: String(number) } });
		}
		case 'assetId':
			if (text === row.value) return { kind: 'unchanged' };
			return write({ assetId: text === '' ? null : text });
		default:
			break;
	}
	// Plain text and multi-line rows: keep line breaks inside, trim the ends.
	if (text === row.value) return { kind: 'unchanged' };
	if (row.key === 'name') {
		return text === '' ? invalid('The name can’t be empty.') : write({ name: text });
	}
	if (row.key === 'description') return write({ description: text });
	return write({ [row.key as NullableKey | PlainKey]: text === '' ? null : text });
}
