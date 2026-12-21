import { describe, expect, it } from 'vitest';
import type { ItemDetail } from '$lib/types';
import { detailRows, itemRow, rowChange, type ItemRow } from './itemRows';

const ITEM: ItemDetail = {
	id: 'i1',
	name: 'Cordless drill',
	description: '18V',
	quantity: 2,
	assetId: '001-044',
	insured: false,
	archived: false,
	manufacturer: 'Makita',
	modelNumber: null,
	serialNumber: '',
	purchasePrice: 0,
	purchaseFrom: null,
	notes: null,
	parent: { id: 'loc-a', name: 'Garage', isLocation: true },
	tags: [],
	fields: [
		{ name: 'Warranty', type: 'text', textValue: '2 years' },
		{ name: 'Barcode', type: 'text', textValue: '4006381333931' },
		{ name: 'Lent to', type: 'text', textValue: 'Jonas' },
		{ name: 'Due back', type: 'text', textValue: '2026-12-01' },
		{ name: 'Weight', type: 'number', textValue: '3' },
		{ name: 'Fragile', type: 'boolean', textValue: 'No' },
	],
	attachments: [],
	thumbnailId: null,
	path: [],
	createdAt: null,
	updatedAt: null,
	state: { status: 'home', loan: null },
};

function row(key: string, item: ItemDetail = ITEM): ItemRow {
	const found = itemRow(item, key);
	if (!found) throw new Error(`no row ${key}`);
	return found;
}

describe('detailRows', () => {
	it('lists the fields in the spec order, then the custom fields, with filled marked', () => {
		const rows = detailRows(ITEM);
		expect(rows.map((r) => [r.label, r.filled])).toEqual([
			['Description', true],
			['Quantity', true],
			['Manufacturer', true],
			['Model', false],
			['Serial', false],
			['Price', false],
			['Purchased from', false],
			['Notes', false],
			['Insured', false],
			['Barcode', true],
			['Warranty', true],
			['Weight', true],
			['Fragile', true],
		]);
	});

	it('never shows the state fields as rows', () => {
		const labels = detailRows(ITEM).map((r) => r.label);
		expect(labels).not.toContain('Lent to');
		expect(labels).not.toContain('Due back');
	});

	it('shows number and boolean custom fields as text, edited as a number and Yes / No', () => {
		expect([row('field:Weight').value, row('field:Weight').kind]).toEqual(['3', 'number']);
		expect([row('field:Fragile').value, row('field:Fragile').kind]).toEqual(['No', 'yesNo']);
	});

	it('offers known custom fields the item lacks as empty rows, but no state field', () => {
		const rows = detailRows(ITEM, ['Condition', 'Warranty', 'Gone reason']);
		const custom = rows.slice(rows.findIndex((r) => r.label === 'Barcode'));
		expect(custom.map((r) => [r.label, r.filled])).toEqual([
			['Barcode', true],
			['Warranty', true],
			['Weight', true],
			['Fragile', true],
			['Condition', false],
		]);
	});

	it('gives each row its current value as text', () => {
		const item = { ...ITEM, purchasePrice: 99.5, insured: true };
		expect(row('purchasePrice', item).value).toBe('99.50');
		expect(row('insured', item).value).toBe('Yes');
		expect(row('quantity').value).toBe('2');
		expect(row('field:Barcode').value).toBe('4006381333931');
	});
});

describe('rowChange', () => {
	it('is unchanged when the input equals the value (spaces ignored)', () => {
		expect(rowChange(row('manufacturer'), ' Makita ')).toEqual({ kind: 'unchanged' });
		expect(rowChange(row('modelNumber'), '')).toEqual({ kind: 'unchanged' });
	});

	it('writes a plain field, and clears it when emptied', () => {
		expect(rowChange(row('modelNumber'), ' DTD153Z ')).toEqual({
			kind: 'write',
			update: { modelNumber: 'DTD153Z' },
		});
		expect(rowChange(row('manufacturer'), '')).toEqual({
			kind: 'write',
			update: { manufacturer: null },
		});
		expect(rowChange(row('description'), '')).toEqual({
			kind: 'write',
			update: { description: '' },
		});
	});

	it('refuses an empty name', () => {
		expect(rowChange(row('name'), '  ')).toMatchObject({ kind: 'invalid' });
		expect(rowChange(row('name'), 'Drill')).toEqual({ kind: 'write', update: { name: 'Drill' } });
	});

	it('takes a whole quantity only', () => {
		expect(rowChange(row('quantity'), '3')).toEqual({ kind: 'write', update: { quantity: 3 } });
		expect(rowChange(row('quantity'), '1.5')).toMatchObject({ kind: 'invalid' });
		expect(rowChange(row('quantity'), '')).toMatchObject({ kind: 'invalid' });
		expect(rowChange(row('quantity'), '-1')).toMatchObject({ kind: 'invalid' });
	});

	it('takes a price with a dot or a comma, and clears it when emptied', () => {
		expect(rowChange(row('purchasePrice'), '12,50')).toEqual({
			kind: 'write',
			update: { purchasePrice: 12.5 },
		});
		expect(rowChange(row('purchasePrice'), 'cheap')).toMatchObject({ kind: 'invalid' });
		const priced = row('purchasePrice', { ...ITEM, purchasePrice: 40 });
		expect(rowChange(priced, '40')).toEqual({ kind: 'unchanged' });
		expect(rowChange(priced, '')).toEqual({ kind: 'write', update: { purchasePrice: null } });
	});

	it('writes Insured from Yes / No', () => {
		expect(rowChange(row('insured'), 'Yes')).toEqual({ kind: 'write', update: { insured: true } });
		expect(rowChange(row('insured'), 'No')).toEqual({ kind: 'unchanged' });
	});

	it('normalises a Barcode through the shared parser and refuses what is not one', () => {
		expect(rowChange(row('field:Barcode'), '036000291452')).toEqual({
			kind: 'write',
			update: { fields: { Barcode: '0036000291452' } },
		});
		expect(rowChange(row('field:Barcode'), '4006381333932')).toMatchObject({ kind: 'invalid' });
		expect(rowChange(row('field:Barcode'), 'a1-281')).toMatchObject({ kind: 'invalid' });
		expect(rowChange(row('field:Barcode'), '')).toEqual({
			kind: 'write',
			update: { fields: { Barcode: null } },
		});
	});

	it('writes only the one custom field it edits', () => {
		expect(rowChange(row('field:Warranty'), '3 years')).toEqual({
			kind: 'write',
			update: { fields: { Warranty: '3 years' } },
		});
	});

	it('writes a number field as its text, refusing what is not a whole number (Homebox keeps integers)', () => {
		expect(rowChange(row('field:Weight'), '12')).toEqual({
			kind: 'write',
			update: { fields: { Weight: '12' } },
		});
		expect(rowChange(row('field:Weight'), '3.0')).toEqual({ kind: 'unchanged' });
		for (const text of ['heavy', '2,5']) {
			expect(rowChange(row('field:Weight'), text)).toEqual({
				kind: 'invalid',
				error: 'Enter a whole number, like 12.',
			});
		}
		expect(rowChange(row('field:Weight'), '')).toEqual({
			kind: 'write',
			update: { fields: { Weight: null } },
		});
	});

	it('writes a Yes / No field as Yes or No', () => {
		expect(rowChange(row('field:Fragile'), 'Yes')).toEqual({
			kind: 'write',
			update: { fields: { Fragile: 'Yes' } },
		});
		expect(rowChange(row('field:Fragile'), 'No')).toEqual({ kind: 'unchanged' });
	});

	it('writes the asset ID, clearing it with null', () => {
		expect(rowChange(row('assetId'), '001-045')).toEqual({
			kind: 'write',
			update: { assetId: '001-045' },
		});
		expect(rowChange(row('assetId'), '')).toEqual({ kind: 'write', update: { assetId: null } });
	});
});
