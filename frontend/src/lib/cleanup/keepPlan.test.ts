import { describe, expect, it } from 'vitest';
import type { ItemDetail } from '$lib/types';
import { keepPlan, planFields } from './keepPlan';

function item(id: string, over: Partial<ItemDetail> & { loan?: [string, string?, string?] } = {}) {
	const { loan, ...rest } = over;
	const fields = [...(rest.fields ?? [])];
	if (loan) {
		fields.push({ name: 'Lent to', type: 'text', textValue: loan[0] });
		if (loan[1]) fields.push({ name: 'Lent since', type: 'text', textValue: loan[1] });
		if (loan[2]) fields.push({ name: 'Due back', type: 'text', textValue: loan[2] });
	}
	return {
		id,
		name: 'USB-C Kabel',
		description: null,
		quantity: 1,
		assetId: null,
		manufacturer: null,
		modelNumber: null,
		serialNumber: null,
		notes: null,
		parent: { id: 'loc1', name: 'Garage' },
		tags: [],
		attachments: [],
		path: [],
		...rest,
		fields,
	} as unknown as ItemDetail;
}
const att = (id: string, title = id) => ({ id, title, type: 'photo', primary: false });

describe('keepPlan', () => {
	it("fills the kept item's empty fields from the first column that has one, left to right", () => {
		const a = item('a');
		const b = item('b', { manufacturer: 'Anker', modelNumber: 'M1' });
		const c = item('c', { manufacturer: 'Belkin', modelNumber: 'M2', serialNumber: 'S3' });
		const plan = keepPlan([a, b, c], 'a');
		expect(plan.keptId).toBe('a');
		expect(plan.deleteIds).toEqual(['b', 'c']);
		expect(plan.fills.map((f) => [f.key, f.fromId, f.value])).toEqual([
			['manufacturer', 'b', 'Anker'],
			['modelNumber', 'b', 'M1'],
			['serialNumber', 'c', 'S3'],
		]);
	});

	it('fills in column order, not in the order the items were passed with the kept one first', () => {
		const a = item('a', { manufacturer: 'Anker' });
		const b = item('b');
		const c = item('c', { manufacturer: 'Belkin' });
		const plan = keepPlan([a, b, c], 'b');
		expect(plan.fills).toEqual([
			expect.objectContaining({ key: 'manufacturer', fromId: 'a', value: 'Anker' }),
		]);
	});

	it('fills custom fields, Barcode included, but never overwrites a value', () => {
		const a = item('a', { fields: [{ name: 'Barcode', type: 'text', textValue: '111' }] });
		const b = item('b', {
			fields: [
				{ name: 'Barcode', type: 'text', textValue: '222' },
				{ name: 'Colour', type: 'text', textValue: 'red' },
			],
		});
		const plan = keepPlan([a, b], 'a');
		expect(plan.fills).toEqual([
			expect.objectContaining({ key: 'field:Colour', label: 'Colour', value: 'red' }),
		]);
		expect(plan.dropped).toEqual([
			expect.objectContaining({ key: 'field:Barcode', fromId: 'b', value: '222' }),
		]);
	});

	it('carries a loan over from a deleted item when the kept one has none, as one unit', () => {
		const a = item('a');
		const b = item('b', { loan: ['Jonas', '2026-01-02', '2026-02-01'] });
		const plan = keepPlan([a, b], 'a');
		expect(plan.fills).toEqual([
			expect.objectContaining({
				key: 'loan',
				fromId: 'b',
				value: 'Jonas, since 2026-01-02, due back 2026-02-01',
				raw: { 'Lent to': 'Jonas', 'Lent since': '2026-01-02', 'Due back': '2026-02-01' },
			}),
		]);
	});

	it("keeps the kept item's own loan and drops the other one", () => {
		const a = item('a', { loan: ['Mia'] });
		const b = item('b', { loan: ['Jonas'] });
		const plan = keepPlan([a, b], 'a');
		expect(plan.fills).toEqual([]);
		expect(plan.dropped).toEqual([
			expect.objectContaining({ key: 'loan', fromId: 'b', value: 'Jonas' }),
		]);
	});

	it('takes a marked value over the kept one and drops what it replaced elsewhere', () => {
		const a = item('a', { notes: 'mine' });
		const b = item('b', { notes: 'bees' });
		const c = item('c', { notes: 'sea' });
		const plan = keepPlan([a, b, c], 'a', { takes: { notes: 'c' } });
		expect(plan.takes).toEqual([
			expect.objectContaining({ key: 'notes', fromId: 'c', value: 'sea' }),
		]);
		// the kept item's own "mine" is replaced (lost, so listed), B's is never used
		expect(plan.dropped.map((d) => [d.key, d.fromId, d.value])).toEqual([
			['notes', 'a', 'mine'],
			['notes', 'b', 'bees'],
		]);
		expect(plan.fills).toEqual([]);
	});

	it('ignores a take that names the kept item, an empty value or an unknown column', () => {
		const a = item('a', { notes: 'mine' });
		const b = item('b');
		const plan = keepPlan([a, b], 'a', { takes: { notes: 'a', description: 'b', name: 'zzz' } });
		expect(plan.takes).toEqual([]);
	});

	it('lists every differing value neither filled nor taken as dropped, equal ones not', () => {
		const a = item('a', { name: 'Kabel', notes: 'x', description: 'same' });
		const b = item('b', { name: 'USB-C Kabel', notes: 'y', description: 'same' });
		const plan = keepPlan([a, b], 'a');
		expect(plan.dropped.map((d) => [d.key, d.fromId, d.value])).toEqual([
			['name', 'b', 'USB-C Kabel'],
			['notes', 'b', 'y'],
		]);
	});

	it('does not drop a value that was filled from that very item', () => {
		const a = item('a');
		const b = item('b', { notes: 'bees' });
		const c = item('c', { notes: 'sea' });
		const plan = keepPlan([a, b, c], 'a');
		expect(plan.fills).toEqual([expect.objectContaining({ key: 'notes', fromId: 'b' })]);
		expect(plan.dropped.map((d) => [d.key, d.fromId])).toEqual([['notes', 'c']]);
	});

	it('takes the location as a value too', () => {
		const a = item('a');
		const b = item('b', { parent: { id: 'loc2', name: 'Cellar' } } as never);
		const plan = keepPlan([a, b], 'a', { takes: { location: 'b' } });
		expect(plan.takes).toEqual([
			expect.objectContaining({ key: 'location', value: 'Cellar', raw: 'loc2' }),
		]);
	});

	it('adds the tags of the deleted items the kept one lacks, each once', () => {
		const cables = { id: 't1', name: 'Cables' };
		const tech = { id: 't2', name: 'Tech' };
		const a = item('a', { tags: [tech] });
		const b = item('b', { tags: [cables, tech] });
		const c = item('c', { tags: [cables] });
		expect(keepPlan([a, b, c], 'a').addTags).toEqual([cables]);
	});

	it('copies every attachment of the deleted items, in column order', () => {
		const a = item('a', { attachments: [att('a1')] as never });
		const b = item('b', { attachments: [att('b1'), att('b2')] as never });
		const c = item('c', { attachments: [att('c1')] as never });
		const plan = keepPlan([a, b, c], 'a');
		expect(plan.attachments.map((x) => [x.fromId, x.attachmentId])).toEqual([
			['b', 'b1'],
			['b', 'b2'],
			['c', 'c1'],
		]);
	});

	describe('asset ID', () => {
		it('needs no choice when none is Tagged', () => {
			const plan = keepPlan([item('a', { assetId: '000-000' }), item('b')], 'a');
			expect(plan.assetId).toEqual({ status: 'none', spare: [] });
		});

		it('keeps the one Tagged number, moving it to the kept item when needed', () => {
			const plan = keepPlan([item('a'), item('b', { assetId: '000-085' })], 'a');
			expect(plan.assetId).toEqual({
				status: 'one',
				assetId: '000-085',
				fromId: 'b',
				spare: [],
			});
		});

		it('asks which number stays when several are Tagged, and the others become spare', () => {
			const a = item('a', { assetId: '000-085' });
			const b = item('b', { assetId: '000-090' });
			const c = item('c', { assetId: '000-091' });
			const ask = keepPlan([a, b, c], 'a');
			expect(ask.assetId).toEqual({
				status: 'choose',
				options: [
					{ itemId: 'a', assetId: '000-085' },
					{ itemId: 'b', assetId: '000-090' },
					{ itemId: 'c', assetId: '000-091' },
				],
				spare: [],
			});
			const picked = keepPlan([a, b, c], 'a', { assetFrom: 'b' });
			expect(picked.assetId).toEqual({
				status: 'one',
				assetId: '000-090',
				fromId: 'b',
				spare: ['000-085', '000-091'],
			});
		});

		it('ignores a choice that is not among the Tagged', () => {
			const a = item('a', { assetId: '000-085' });
			const b = item('b', { assetId: '000-090' });
			expect(keepPlan([a, b], 'a', { assetFrom: 'zzz' }).assetId.status).toBe('choose');
		});
	});

	it('is a plain, serialisable value', () => {
		const plan = keepPlan([item('a'), item('b', { notes: 'x' })], 'a');
		expect(JSON.parse(JSON.stringify(plan))).toEqual(plan);
	});
});

describe('planFields', () => {
	it('reads an item as comparable values: empty ones are absent, the loan is one value', () => {
		const values = planFields(item('a', { notes: 'n', loan: ['Mia', '2026-01-01'] }));
		expect(values.notes.value.text).toBe('n');
		expect(values.manufacturer).toBeUndefined();
		expect(values.loan.value.text).toBe('Mia, since 2026-01-01');
		expect(values.name.value.text).toBe('USB-C Kabel');
		expect(values.location.value.text).toBe('Garage');
	});
});
