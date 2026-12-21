import { describe, expect, it } from 'vitest';
import { QuickAddForm } from './quickAddForm.svelte';

describe('QuickAddForm: what is missing', () => {
	it('needs a name and a location before it can save', () => {
		const form = new QuickAddForm();
		expect(form.missing).toEqual(['name', 'location']);
		expect(form.missingText).toBe('Name and location needed');
		expect(form.canSave).toBe(false);

		form.type('name', 'Drill');
		expect(form.missingText).toBe('Location needed');

		form.setLocation({ id: 'loc1', path: 'Garage › Shelf A' }, null);
		expect(form.missing).toEqual([]);
		expect(form.missingText).toBe('');
		expect(form.canSave).toBe(true);
	});

	it('names only the name when just the location is set', () => {
		const form = new QuickAddForm();
		form.setLocation({ id: 'loc1', path: 'Garage' }, null);
		expect(form.missingText).toBe('Name needed');
	});

	it('treats a whitespace-only name as missing', () => {
		const form = new QuickAddForm();
		form.type('name', '   ');
		expect(form.missing).toContain('name');
	});
});

describe('QuickAddForm: source chips', () => {
	it('a typed field has no chip, a location from a source carries it', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		expect(form.field('name').source).toBeNull();

		form.setLocation({ id: 'l', path: 'Garage' }, 'lastUsed');
		expect(form.location?.source).toBe('lastUsed');
	});

	it('typing over a filled field drops its chip', () => {
		const form = new QuickAddForm();
		form.setLocation({ id: 'l', path: 'Garage' }, 'scan');
		form.setLocation({ id: 'm', path: 'Attic' }, null);
		expect(form.location).toEqual({ id: 'm', path: 'Attic', source: null });
	});
});

describe('QuickAddForm: the merge rule', () => {
	it('a source fills an empty field with its chip', () => {
		const form = new QuickAddForm();
		expect(form.fill('name', 'Bosch drill', 'lookup')).toBe('filled');
		expect(form.field('name')).toMatchObject({ value: 'Bosch drill', source: 'lookup' });
	});

	it('never replaces a typed value: a different answer becomes a pill', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		expect(form.fill('name', 'Bosch drill', 'ai')).toBe('pill');
		expect(form.field('name').value).toBe('Drill');
		expect(form.field('name').pills).toEqual([{ source: 'ai', value: 'Bosch drill' }]);
	});

	it('the same value as the field makes no pill', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		expect(form.fill('name', 'drill', 'ai')).toBe('ignored');
		expect(form.field('name').pills).toEqual([]);
	});

	it('a newer answer from the same source replaces that source pill only', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		form.fill('name', 'A', 'ai');
		form.fill('name', 'B', 'lookup');
		form.fill('name', 'C', 'ai');
		expect(form.field('name').pills).toEqual([
			{ source: 'lookup', value: 'B' },
			{ source: 'ai', value: 'C' },
		]);
	});

	it('use puts the pill value in the field with its chip; x dismisses', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		form.fill('name', 'Bosch', 'ai');
		form.fill('name', 'Hammer', 'lookup');
		form.usePill('name', 'ai');
		expect(form.field('name')).toMatchObject({ value: 'Bosch', source: 'ai' });
		form.dismissPill('name', 'lookup');
		expect(form.field('name').pills.some((p) => p.source === 'lookup')).toBe(false);
	});

	it('clearing a field makes it empty again, so the next answer fills it', () => {
		const form = new QuickAddForm();
		form.fill('name', 'A', 'ai');
		form.type('name', '');
		expect(form.fill('name', 'B', 'ai')).toBe('filled');
		expect(form.field('name').value).toBe('B');
	});

	it('an empty answer changes nothing', () => {
		const form = new QuickAddForm();
		expect(form.fill('name', '  ', 'ai')).toBe('ignored');
		expect(form.field('name').value).toBe('');
	});
});

describe('QuickAddForm: the More fold', () => {
	it('lists the filled folded fields in the closed summary', () => {
		const form = new QuickAddForm();
		expect(form.moreSummary).toBe('More');
		form.type('model', 'GSB 18');
		form.type('serial', '123');
		expect(form.moreSummary).toBe('More · Model, Serial');
		form.type('barcode', '4006381333931');
		form.type('purchasedFrom', 'Obi');
		expect(form.moreSummary).toBe('More · Model, Serial, Purchased from, Product barcode');
	});
});

describe('QuickAddForm: the save request', () => {
	it('sends the typed fields in the one-call save shape, leaving empty ones out', () => {
		const form = new QuickAddForm();
		form.type('name', ' Drill ');
		form.setLocation({ id: 'loc1', path: 'Garage' }, null);
		form.type('quantity', '3');
		form.setTags([{ id: 't1', name: 'Tools' }]);
		form.type('model', 'GSB 18');
		form.type('price', '49.90');
		expect(form.request()).toEqual({
			name: 'Drill',
			locationId: 'loc1',
			quantity: 3,
			tagIds: ['t1'],
			modelNumber: 'GSB 18',
			purchasePrice: 49.9,
		});
	});

	it('falls back to quantity 1 and drops an unreadable price', () => {
		const form = new QuickAddForm();
		form.type('name', 'x');
		form.setLocation({ id: 'l', path: 'p' }, null);
		form.type('quantity', '0');
		form.type('price', 'abc');
		expect(form.request()).toEqual({ name: 'x', locationId: 'l', quantity: 1, tagIds: [] });
	});

	it('accepts a comma as the price decimal separator', () => {
		const form = new QuickAddForm();
		form.type('name', 'x');
		form.setLocation({ id: 'l', path: 'p' }, null);
		form.type('price', '49,90');
		expect(form.request().purchasePrice).toBe(49.9);
	});

	it('maps every folded field and the asset tag', () => {
		const form = new QuickAddForm();
		form.type('name', 'x');
		form.setLocation({ id: 'l', path: 'p' }, null);
		form.type('description', 'd');
		form.type('manufacturer', 'Bosch');
		form.type('serial', 'S1');
		form.type('purchasedFrom', 'Obi');
		form.type('notes', 'n');
		form.type('barcode', '4006381333931');
		form.type('assetTag', '001-312');
		expect(form.request()).toMatchObject({
			description: 'd',
			manufacturer: 'Bosch',
			serialNumber: 'S1',
			purchaseFrom: 'Obi',
			notes: 'n',
			barcode: '4006381333931',
			assetId: '001-312',
		});
	});

	it('refuses to build a request while Name or Location is missing', () => {
		expect(() => new QuickAddForm().request()).toThrow();
	});
});

describe('QuickAddForm: Add another', () => {
	it('clears the form but keeps the location as Last used', () => {
		const form = new QuickAddForm();
		form.type('name', 'Drill');
		form.type('model', 'M');
		form.fill('description', 'x', 'ai');
		form.setTags([{ id: 't', name: 'T' }]);
		form.setLocation({ id: 'l', path: 'Garage' }, 'scan');
		form.reset({ keepLocation: true });
		expect(form.field('name').value).toBe('');
		expect(form.field('model').value).toBe('');
		expect(form.field('quantity').value).toBe('1');
		expect(form.tags).toEqual([]);
		expect(form.location).toEqual({ id: 'l', path: 'Garage', source: 'lastUsed' });
	});

	it('can clear everything including the location', () => {
		const form = new QuickAddForm();
		form.setLocation({ id: 'l', path: 'Garage' }, null);
		form.reset();
		expect(form.location).toBeNull();
	});
});

describe('QuickAddForm: draft snapshot', () => {
	it('restores every field with its chip, pills, location and tags into a fresh form', () => {
		const a = new QuickAddForm();
		a.type('name', 'Kabel');
		a.fill('model', 'X1', 'lookup');
		a.fill('name', 'Cable', 'ai');
		a.setLocation({ id: 'l1', path: 'Garage' }, 'scan');
		a.setTags([{ id: 't1', name: 'Tools' }]);
		const b = new QuickAddForm();
		b.restore(a.snapshot());
		expect(b.snapshot()).toEqual(a.snapshot());
		expect(b.field('model')).toEqual({ value: 'X1', source: 'lookup', pills: [] });
		expect(b.field('name').pills).toEqual([{ source: 'ai', value: 'Cable' }]);
		expect(b.location).toEqual({ id: 'l1', path: 'Garage', source: 'scan' });
		expect(b.tags).toEqual([{ id: 't1', name: 'Tools' }]);
	});

	it('survives a JSON round trip and tolerates fields a newer snapshot lacks', () => {
		const a = new QuickAddForm();
		a.type('serial', 'SN1');
		const stored = JSON.parse(JSON.stringify(a.snapshot()));
		delete stored.fields.notes;
		const b = new QuickAddForm();
		b.restore(stored);
		expect(b.field('serial').value).toBe('SN1');
		expect(b.field('notes').value).toBe('');
		expect(b.field('quantity').value).toBe('1');
	});

	it('is empty until something other than the Last used location is on it', () => {
		const f = new QuickAddForm();
		expect(f.isEmpty).toBe(true);
		f.setLocation({ id: 'l', path: 'P' }, 'lastUsed');
		expect(f.isEmpty).toBe(true);
		f.setLocation({ id: 'l', path: 'P' }, 'locationPage');
		expect(f.isEmpty).toBe(false);
		f.reset();
		f.type('quantity', '2');
		expect(f.isEmpty).toBe(false);
		f.reset();
		f.setTags([{ id: 't', name: 'T' }]);
		expect(f.isEmpty).toBe(false);
	});
});
