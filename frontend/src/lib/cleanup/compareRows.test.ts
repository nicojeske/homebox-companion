import { describe, expect, it } from 'vitest';
import type { ItemDetail } from '$lib/types';
import { compareRows } from './compareRows';

const item = (id: string, over: Record<string, unknown> = {}) =>
	({
		id,
		name: 'USB-C Kabel',
		description: null,
		assetId: null,
		manufacturer: null,
		modelNumber: null,
		serialNumber: null,
		notes: null,
		parent: { id: 'l', name: 'Garage' },
		tags: [],
		fields: [],
		attachments: [],
		...over,
	}) as unknown as ItemDetail;

describe('compareRows', () => {
	it('lists the rows in the spec order, with Tags and Attachments (a count) as rows', () => {
		const rows = compareRows([
			item('a', { fields: [{ name: 'Barcode', type: 'text', textValue: '123' }] }),
			item('b', { fields: [{ name: 'Lent to', type: 'text', textValue: 'Jonas' }] }),
		]);
		expect(rows.map((r) => r.label)).toEqual([
			'Name',
			'Location',
			'Asset ID',
			'Barcode',
			'Manufacturer',
			'Model',
			'Serial',
			'Description',
			'Notes',
			'Tags',
			'Loan',
			'Attachments',
		]);
	});

	it('reads each row from an item', () => {
		const a = item('a', {
			assetId: '000-090',
			tags: [
				{ id: '2', name: 'Tech' },
				{ id: '1', name: 'Cables' },
			],
			attachments: [{ id: 'x' }, { id: 'y' }],
		});
		const by = Object.fromEntries(compareRows([a]).map((r) => [r.key, r.text(a)]));
		expect(by.assetId).toBe('000-090');
		expect(by.tags).toBe('Cables, Tech');
		expect(by.attachments).toBe('2');
		expect(by.location).toBe('Garage');
	});

	it('only plain values can be taken', () => {
		const take = Object.fromEntries(compareRows([item('a')]).map((r) => [r.key, r.take]));
		expect(take).toMatchObject({ name: true, assetId: false, tags: false, attachments: false });
	});
});
