import type { BarcodeLookup } from '$lib/api/barcode';
import { describe, expect, it, vi } from 'vitest';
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

	it('has something to keep once more than the Last used location is on it', () => {
		const f = new QuickAddForm();
		expect(f.hasSomethingToKeep).toBe(false);
		f.setLocation({ id: 'l', path: 'P' }, 'lastUsed');
		expect(f.hasSomethingToKeep).toBe(false);
		f.setLocation({ id: 'l', path: 'P' }, 'locationPage');
		expect(f.hasSomethingToKeep).toBe(true);
		f.reset();
		f.type('quantity', '2');
		expect(f.hasSomethingToKeep).toBe(true);
		f.reset();
		f.setTags([{ id: 't', name: 'T' }]);
		expect(f.hasSomethingToKeep).toBe(true);
	});
});

const HIT = (over: Partial<BarcodeLookup['product'] & object> = {}): BarcodeLookup => ({
	code: '4006381333931',
	status: 'hit',
	product: {
		title: 'Stabilo Point 88',
		brand: 'STABILO',
		image_url: 'http://x/y.jpg',
		category: 'Pens',
		model: '88/57',
		description: 'Fineliner',
		...over,
	},
	cached: false,
	looked_up_at: '2026-12-21T10:00:00Z',
});

describe('QuickAddForm: a barcode lookup', () => {
	it('a hit fills empty Name, Manufacturer, Model and Description with the Lookup chip, never Tags', () => {
		const form = new QuickAddForm();
		form.applyLookup(HIT());
		expect(form.field('name')).toEqual({ value: 'Stabilo Point 88', source: 'lookup', pills: [] });
		expect(form.field('manufacturer').value).toBe('STABILO');
		expect(form.field('model')).toMatchObject({ value: '88/57', source: 'lookup' });
		expect(form.field('description')).toMatchObject({ value: 'Fineliner', source: 'lookup' });
		expect(form.tags).toEqual([]);
	});

	it('keeps a typed Name and offers the lookup title as a Lookup pill', () => {
		const form = new QuickAddForm();
		form.type('name', 'Marker');
		form.applyLookup(HIT());
		expect(form.field('name')).toEqual({
			value: 'Marker',
			source: null,
			pills: [{ source: 'lookup', value: 'Stabilo Point 88' }],
		});
		form.usePill('name', 'lookup');
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'lookup' });
	});

	it('a second lookup replaces the first Lookup pill; a cleared field is filled again', () => {
		const form = new QuickAddForm();
		form.type('name', 'Marker');
		form.applyLookup(HIT());
		form.applyLookup(HIT({ title: 'Other pen' }));
		expect(form.field('name').pills).toEqual([{ source: 'lookup', value: 'Other pen' }]);
		form.type('manufacturer', '');
		form.applyLookup(HIT({ brand: 'Pelikan' }));
		expect(form.field('manufacturer')).toMatchObject({ value: 'Pelikan', source: 'lookup' });
	});

	it('skips what the product lacks (older cached hits have no model or description)', () => {
		const form = new QuickAddForm();
		form.applyLookup(HIT({ model: undefined, description: null, brand: null }));
		expect(form.field('model').value).toBe('');
		expect(form.field('description').value).toBe('');
		expect(form.field('manufacturer').value).toBe('');
	});

	it('a miss, the limit or an error fills nothing but is kept for the card', () => {
		const form = new QuickAddForm();
		const miss: BarcodeLookup = { ...HIT(), status: 'miss', product: null };
		form.applyLookup(miss);
		expect(form.field('name').value).toBe('');
		expect(form.lookup).toEqual(miss);
	});

	it('travels in the draft snapshot and is cleared by reset', () => {
		const a = new QuickAddForm();
		a.applyLookup(HIT());
		const b = new QuickAddForm();
		b.restore(JSON.parse(JSON.stringify(a.snapshot())));
		expect(b.lookup).toEqual(a.lookup);
		expect(b.field('name').source).toBe('lookup');
		const old = new QuickAddForm();
		old.restore({});
		expect(old.lookup).toBeNull();
		b.reset();
		expect(b.lookup).toBeNull();
	});

	it('a lookup alone makes the form a draft', () => {
		const form = new QuickAddForm();
		form.setLookup({ ...HIT(), status: 'miss', product: null });
		expect(form.hasContent).toBe(true);
	});
});

describe('QuickAddForm: AI Tags (#116)', () => {
	const known = [
		{ id: 't1', name: 'Pens' },
		{ id: 't2', name: 'Office' },
	];

	it('with empty Tags, a name that matches an existing Tag fills as an AI chip', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['pens'], known);
		expect(form.tags).toEqual([{ id: 't1', name: 'Pens' }]);
		expect(form.isAiTag('t1')).toBe(true);
		expect(form.tagOffers).toEqual([]);
	});

	it('a name with no match is only a "+ Tag" offer, nothing is added', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], known);
		expect(form.tags).toEqual([]);
		expect(form.tagOffers).toEqual(['Fineliner']);
	});

	it('once Tags holds anything, every AI Tag is an offer, matching or not', () => {
		const form = new QuickAddForm();
		form.setTags([{ id: 't2', name: 'Office' }]);
		form.offerAiTags(['Pens', 'Fineliner'], known);
		expect(form.tags).toEqual([{ id: 't2', name: 'Office' }]);
		expect(form.tagOffers).toEqual(['Pens', 'Fineliner']);
	});

	it('mixed answer on empty Tags: matches fill, the rest are offers; repeats are not doubled', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Pens', 'Fineliner', 'fine-liner', 'Office'], known);
		expect(form.tags.map((t) => t.id)).toEqual(['t1', 't2']);
		expect(form.tagOffers).toEqual(['Fineliner']);
	});

	it('drops an offer, and an offer already in Tags is not offered', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], known);
		form.dismissTagOffer('Fineliner');
		expect(form.tagOffers).toEqual([]);
		form.setTags([{ id: 't1', name: 'Pens' }]);
		form.offerAiTags(['Pens'], known);
		expect(form.tagOffers).toEqual([]);
	});

	it('a dismissed offer stays away when the AI answers again, also after a draft restore', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner', 'Office'], []);
		form.dismissTagOffer('Fineliner');
		form.offerAiTags(['fine-liner', 'Desk'], known);
		expect(form.tagOffers).toEqual(['Office', 'Desk']);
		const restored = new QuickAddForm();
		restored.restore(form.snapshot());
		restored.offerAiTags(['Fineliner'], known);
		expect(restored.tagOffers).toEqual(['Office', 'Desk']);
		restored.reset();
		restored.offerAiTags(['Fineliner'], known);
		expect(restored.tagOffers).toEqual(['Fineliner']);
	});

	it('a dismissed name the AI matches to an existing Tag is not filled either', () => {
		const form = new QuickAddForm();
		form.setTags([{ id: 't2', name: 'Office' }]);
		form.offerAiTags(['Pens'], known);
		form.dismissTagOffer('Pens');
		form.setTags([]);
		form.offerAiTags(['Pens'], known);
		expect(form.tags).toEqual([]);
		expect(form.tagOffers).toEqual([]);
	});

	it('an offer added with one tap is not remembered as dismissed', async () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Fineliner'], []);
		const directory = {
			fetch: async () => [],
			create: async (name: string) => ({ id: 'n1', name }),
		};
		expect(await form.acceptTagOffer('Fineliner', directory)).toBe('added');
		form.setTags([]);
		form.offerAiTags(['Fineliner'], []);
		expect(form.tagOffers).toEqual(['Fineliner']);
	});

	it('setTags drops the AI mark of a Tag taken out and offers that are now Tags', () => {
		const form = new QuickAddForm();
		form.offerAiTags(['Pens', 'Fineliner'], known);
		form.setTags([{ id: 'n1', name: 'fineliner' }]);
		expect(form.isAiTag('t1')).toBe(false);
		expect(form.tagOffers).toEqual([]);
	});

	it('the draft carries AI marks and offers; reset clears them', () => {
		const a = new QuickAddForm();
		a.offerAiTags(['Pens', 'Fineliner'], known);
		const b = new QuickAddForm();
		b.restore(a.snapshot());
		expect(b.isAiTag('t1')).toBe(true);
		expect(b.tagOffers).toEqual(['Fineliner']);
		expect(b.hasContent).toBe(true);
		b.reset();
		expect(b.tagOffers).toEqual([]);
		expect(b.isAiTag('t1')).toBe(false);
	});
});

describe('QuickAddForm: moving an Asset tag (#118)', () => {
	const holder = { id: 'i1', name: 'Drill', isLocation: false };

	it('the save carries moveTagFrom with the Asset tag', () => {
		const form = new QuickAddForm();
		form.type('name', 'Saw');
		form.setLocation({ id: 'l1', path: 'Garage' }, null);
		form.set('assetTag', '001-044', 'scan');
		form.setMoveFrom(holder);
		expect(form.request()).toMatchObject({ assetId: '001-044', moveTagFrom: 'i1' });
	});

	it('a changed or cleared Asset tag forgets the move', () => {
		const form = new QuickAddForm();
		form.set('assetTag', '001-044', 'scan');
		form.setMoveFrom(holder);
		form.set('assetTag', '001-045', 'scan');
		expect(form.moveFrom).toBeNull();
	});

	it('survives the draft and counts as something in the form; reset drops it', () => {
		const form = new QuickAddForm();
		form.set('assetTag', '001-044', 'scan');
		form.setMoveFrom(holder);
		const copy = new QuickAddForm();
		copy.restore(form.snapshot());
		expect(copy.moveFrom).toEqual(holder);
		form.reset();
		expect(form.moveFrom).toBeNull();
		const old = new QuickAddForm();
		old.restore({ ...form.snapshot(), moveFrom: undefined });
		expect(old.moveFrom).toBeNull();
	});
});

describe('QuickAddForm: Quantity at its default', () => {
	it('counts as empty for a source while nobody set it, so the AI fills it', () => {
		const form = new QuickAddForm();
		expect(form.fill('quantity', '4', 'ai')).toBe('filled');
		expect(form.field('quantity')).toMatchObject({ value: '4', source: 'ai' });
	});

	it('does not count as empty once typed, even when typed back to 1', () => {
		const form = new QuickAddForm();
		form.type('quantity', '1');
		expect(form.fill('quantity', '4', 'ai')).toBe('pill');
		expect(form.field('quantity').value).toBe('1');
	});

	it('remembers the touch through the draft and forgets it on reset', () => {
		const form = new QuickAddForm();
		form.type('quantity', '1');
		const copy = new QuickAddForm();
		copy.restore(form.snapshot());
		expect(copy.fill('quantity', '4', 'ai')).toBe('pill');
		form.reset();
		expect(form.fill('quantity', '4', 'ai')).toBe('filled');
	});
});

describe('QuickAddForm: source values longer than the server accepts', () => {
	it('clips a lookup or AI Name to 255 and Description to 1000 characters', () => {
		const form = new QuickAddForm();
		form.fill('name', 'n'.repeat(300), 'lookup');
		form.fill('description', 'd'.repeat(1200), 'ai');
		expect(form.field('name').value).toHaveLength(255);
		expect(form.field('description').value).toHaveLength(1000);
	});

	it('clips a pill too, so "use" cannot make Save fail', () => {
		const form = new QuickAddForm();
		form.type('description', 'mine');
		form.fill('description', 'd'.repeat(1200), 'ai');
		expect(form.field('description').pills[0].value).toHaveLength(1000);
	});
});

describe('QuickAddForm: the open tag picker', () => {
	it('settles at once while the picker is closed', async () => {
		const form = new QuickAddForm();
		expect(await form.whenTagsSettled(50)).toBe(true);
	});

	it('waits for the picker to hand over its Tags, then settles', async () => {
		const form = new QuickAddForm();
		form.setTagsEditing(true);
		const settled = form.whenTagsSettled(1000);
		form.setTags([{ id: 't1', name: 'Tools' }]);
		form.setTagsEditing(false);
		expect(await settled).toBe(true);
		expect(form.tags).toEqual([{ id: 't1', name: 'Tools' }]);
	});

	it("takes the picker's Tags and keeps one a tapped offer added while it was open", () => {
		const form = new QuickAddForm();
		form.setTags([
			{ id: 't1', name: 'Tools' },
			{ id: 't2', name: 'Garage' },
		]);
		form.setTagsEditing(true);
		form.offerAiTags(['Drills'], []);
		form.setTags([...form.tags, { id: 'n1', name: 'Drills' }]);
		form.takePickedTags([
			{ id: 't1', name: 'Tools' },
			{ id: 't3', name: 'Shed' },
		]);
		form.setTagsEditing(false);
		expect(form.tags.map((t) => t.id)).toEqual(['t1', 't3', 'n1']);
	});

	it('gives up when the picker stays open', async () => {
		const form = new QuickAddForm();
		form.setTagsEditing(true);
		expect(await form.whenTagsSettled(20)).toBe(false);
	});
});

describe('QuickAddForm.correct (Tell the AI)', () => {
	it('replaces empty and AI-filled fields, pills typed ones, ignores empty answers', () => {
		const form = new QuickAddForm();
		form.type('name', 'Tool');
		form.fill('description', 'old', 'ai');
		form.set('manufacturer', 'Acme', 'lookup');
		expect(form.correct('name', 'Socket')).toBe('pill');
		expect(form.correct('description', 'new')).toBe('filled');
		expect(form.correct('manufacturer', 'Bosch')).toBe('filled');
		expect(form.correct('model', 'X1')).toBe('filled');
		expect(form.correct('serial', '  ')).toBe('ignored');
		expect(form.field('name')).toMatchObject({
			value: 'Tool',
			pills: [{ source: 'ai', value: 'Socket' }],
		});
		expect(form.field('description')).toMatchObject({ value: 'new', source: 'ai' });
		expect(form.field('manufacturer')).toMatchObject({ value: 'Bosch', source: 'ai' });
		expect(form.field('model')).toMatchObject({ value: 'X1', source: 'ai' });
	});

	it('a value the field already has is no change: chip and value stay, an old AI pill goes', () => {
		const form = new QuickAddForm();
		form.set('model', 'X1', 'lookup');
		form.fill('model', 'X2', 'ai');
		expect(form.correct('model', ' X1 ')).toBe('ignored');
		expect(form.field('model')).toMatchObject({ value: 'X1', source: 'lookup', pills: [] });
		expect(form.correct('quantity', '1')).toBe('ignored');
		expect(form.field('quantity').source).toBeNull();
		expect(form.correct('model', 'x1')).toBe('filled');
	});

	it('takes an untouched quantity of 1 but pills a typed one', () => {
		const form = new QuickAddForm();
		expect(form.correct('quantity', '4')).toBe('filled');
		form.type('quantity', '2');
		expect(form.correct('quantity', '3')).toBe('pill');
		expect(form.field('quantity').value).toBe('2');
	});
});

describe('QuickAddForm.acceptTagOffer (#187)', () => {
	const KNOWN = [
		{ id: 't1', name: 'Pens' },
		{ id: 't2', name: 'Office' },
	];
	const tags = () => ({
		fetch: vi.fn(async () => KNOWN),
		create: vi.fn(async (name: string) => ({ id: 'n1', name })),
	});
	const offering = (name: string) => {
		const form = new QuickAddForm();
		form.setTags([{ id: 'x', name: 'Tools' }]);
		form.offerAiTags([name], KNOWN);
		return form;
	};

	it('adds a matching Tag at once with the AI mark, creating nothing', async () => {
		const form = offering('pens');
		const dir = tags();
		expect(await form.acceptTagOffer('pens', dir)).toBe('added');
		expect(form.tags.map((t) => t.name)).toEqual(['Tools', 'Pens']);
		expect(form.isAiTag('t1')).toBe(true);
		expect(form.tagOffers).toEqual([]);
		expect(dir.create).not.toHaveBeenCalled();
	});

	it('creates a new name with no close Tag and adds it with the AI mark', async () => {
		const form = offering('Notenbuch');
		const dir = tags();
		expect(await form.acceptTagOffer('Notenbuch', dir)).toBe('added');
		expect(dir.create).toHaveBeenCalledWith('Notenbuch');
		expect(form.tags).toContainEqual({ id: 'n1', name: 'Notenbuch' });
		expect(form.isAiTag('n1')).toBe(true);
		expect(form.tagOffers).toEqual([]);
	});

	it('asks for the picker when the name is close to an existing Tag', async () => {
		const form = offering('Pen');
		const dir = tags();
		expect(await form.acceptTagOffer('Pen', dir)).toBe('pick');
		expect(dir.create).not.toHaveBeenCalled();
		expect(form.tagOffers).toEqual(['Pen']);
	});

	it('keeps the offer when the create fails, and can be tried again', async () => {
		const form = offering('Notenbuch');
		const dir = tags();
		dir.create.mockRejectedValueOnce(new Error('down'));
		expect(await form.acceptTagOffer('Notenbuch', dir)).toBe('failed');
		expect(form.tagOffers).toEqual(['Notenbuch']);
		expect(form.tags.map((t) => t.name)).toEqual(['Tools']);
		expect(await form.acceptTagOffer('Notenbuch', dir)).toBe('added');
	});

	it('creates nothing when the Tags cannot be read', async () => {
		const form = offering('Notenbuch');
		const dir = tags();
		dir.fetch.mockRejectedValueOnce(new Error('down'));
		expect(await form.acceptTagOffer('Notenbuch', dir)).toBe('failed');
		expect(dir.create).not.toHaveBeenCalled();
	});

	it('does nothing on a second tap while creating, and Save waits for the Tag', async () => {
		const form = offering('Notenbuch');
		const dir = tags();
		const first = form.acceptTagOffer('Notenbuch', dir);
		expect(form.isCreatingTag('Notenbuch')).toBe(true);
		expect(await form.acceptTagOffer('Notenbuch', dir)).toBe('ignored');
		const settled = form.whenTagsSettled(1000).then(() => form.tags.length);
		expect(await first).toBe('added');
		expect(await settled).toBe(2);
		expect(dir.create).toHaveBeenCalledTimes(1);
		expect(form.isCreatingTag('Notenbuch')).toBe(false);
	});

	it('leaves a form that was reset meanwhile alone', async () => {
		const form = offering('Notenbuch');
		const first = form.acceptTagOffer('Notenbuch', tags());
		form.reset();
		expect(await first).toBe('ignored');
		expect(form.tags).toEqual([]);
	});
});

describe('QuickAddForm.aiNote (Tell the AI)', () => {
	it('is kept in the snapshot, comes back on restore and clears on reset', () => {
		const form = new QuickAddForm();
		form.aiNote = 'a spare part for the dishwasher';
		const copy = new QuickAddForm();
		copy.restore(form.snapshot());
		expect(copy.aiNote).toBe('a spare part for the dishwasher');
		copy.restore({});
		expect(copy.aiNote).toBe('');
		form.reset();
		expect(form.aiNote).toBe('');
	});

	it('alone does not make the form count as filled', () => {
		const form = new QuickAddForm();
		form.aiNote = 'x';
		expect(form.hasSomethingToKeep).toBe(false);
	});

	it('is never part of the item that is written', () => {
		const form = new QuickAddForm();
		form.type('name', 'Socket');
		form.setLocation({ id: 'a', path: 'Garage' }, null);
		form.aiNote = 'secret note';
		expect(JSON.stringify(form.request())).not.toContain('secret note');
	});
});

describe('QuickAddForm.offerAiTags: what it did', () => {
	const known = [{ id: 't1', name: 'Pens' }];

	it('says whether a Tag was filled, only offered, or nothing was new', () => {
		const form = new QuickAddForm();
		expect(form.offerAiTags(['Pens', 'Fineliner'], known)).toBe('filled');
		expect(form.offerAiTags(['Pens', 'Fineliner'], known)).toBe('ignored');
		expect(form.offerAiTags(['Office'], known)).toBe('pill');
	});
});

describe('QuickAddForm: the name is one line', () => {
	it('turns line breaks from any source into spaces', () => {
		const form = new QuickAddForm();
		form.type('name', 'Bosch\r\nDrill\nGSR');
		expect(form.field('name').value).toBe('Bosch Drill GSR');
		form.set('name', 'Cordless\rDrill', 'scan');
		expect(form.field('name').value).toBe('Cordless Drill');
		form.fill('name', 'Hammer\ndrill', 'ai');
		expect(form.field('name').pills[0]?.value).toBe('Hammer drill');
	});

	it('leaves the line breaks of other fields', () => {
		const form = new QuickAddForm();
		form.type('description', 'a\nb');
		expect(form.field('description').value).toBe('a\nb');
	});
});

describe('QuickAddForm: what there is to keep and to tell', () => {
	it('keeps a picked location without it being content', () => {
		const form = new QuickAddForm();
		expect([form.hasSomethingToKeep, form.hasContent]).toEqual([false, false]);
		form.setLocation({ id: 'l', path: 'Garage' }, 'lastUsed');
		expect([form.hasSomethingToKeep, form.hasContent]).toEqual([false, false]);
		form.setLocation({ id: 'l', path: 'Garage' }, null);
		expect([form.hasSomethingToKeep, form.hasContent]).toEqual([true, false]);
		form.type('description', 'red');
		expect([form.hasSomethingToKeep, form.hasContent]).toEqual([true, true]);
	});
});
