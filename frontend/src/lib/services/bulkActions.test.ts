import { describe, expect, it } from 'vitest';
import {
	addTagSpec,
	confirmFor,
	dismissSpec,
	goneSpec,
	lendSpec,
	moveGate,
	moveSpec,
	notGoneSpec,
	removeTagSpec,
	returnedSpec,
	tagsOn,
	type BulkTarget,
} from './bulkActions';

const home = { status: 'home', loan: null } as const;
const lent = { status: 'lent', loan: null } as const;
const gone = { status: 'gone', loan: null } as const;
const t = (id: string, state: BulkTarget['state'], parentId = 'attic'): BulkTarget => ({
	id,
	name: id,
	photoId: null,
	state,
	parentId,
});
const garage = moveSpec({ id: 'garage', name: 'Garage' });

describe('confirmFor Move', () => {
	it('names the count, the destination, the loans that end and the item that comes back', () => {
		const targets = [
			...Array.from({ length: 8 }, (_, i) => t(`h${i}`, home)),
			t('l1', lent),
			t('l2', lent),
			t('l3', lent),
			t('g1', gone),
		];
		expect(confirmFor(garage, targets)).toEqual({
			title: 'Move to Garage',
			headline: '12 items → Garage',
			lines: ['3 are lent out: their loans end.', '1 is gone: it comes back.'],
			button: 'Move 12',
		});
	});

	it('counts items already at home in the destination as skipped', () => {
		const c = confirmFor(garage, [t('a', home, 'garage'), t('b', home), t('c', lent, 'garage')]);
		expect(c.lines).toEqual(['1 is lent out: its loan ends.', '1 is already there and skipped.']);
	});

	it('says item for one', () => {
		expect(confirmFor(garage, [t('a', home)]).headline).toBe('1 item → Garage');
	});
});

describe('moveGate', () => {
	it('starts at once when nothing is unusual, "already there" included', () => {
		expect(moveGate('garage', [t('a', home), t('b', home, 'garage')])).toBe('start');
	});

	it('asks when a loan ends, a gone item comes back or an item could not be re-read', () => {
		expect(moveGate('garage', [t('a', home), t('b', lent)])).toBe('confirm');
		expect(moveGate('garage', [t('a', gone)])).toBe('confirm');
		expect(moveGate('garage', [{ ...t('a', home), unread: true }])).toBe('confirm');
		expect(moveGate('garage', [t('a', undefined)])).toBe('confirm');
	});

	it('writes nothing when every item is already there', () => {
		expect(moveGate('garage', [t('a', home, 'garage'), t('b', home, 'garage')])).toBe('nothing');
	});
});

describe('confirmFor Returned and Not gone after all', () => {
	it('counts lent items as returned and the rest as skipped', () => {
		const targets = [
			...Array.from({ length: 5 }, (_, i) => t(`l${i}`, lent)),
			...Array.from({ length: 3 }, (_, i) => t(`h${i}`, home)),
		];
		const c = confirmFor(returnedSpec(), targets);
		expect(c.headline).toBe('5 returned · 3 not lent: skipped');
		expect(c.button).toBe('Return 5');
	});

	it('says nothing about skips when all fit', () => {
		expect(confirmFor(returnedSpec(), [t('a', lent)]).headline).toBe('1 returned');
	});

	it('brings back gone items and skips the rest', () => {
		const c = confirmFor(notGoneSpec(), [t('a', gone), t('b', gone), t('c', home), t('d', lent)]);
		expect(c.headline).toBe('2 brought back · 2 not gone: skipped');
		expect(c.button).toBe('Bring back 2');
	});
});

describe('confirmFor Gone', () => {
	it('ends loans, skips gone items', () => {
		const c = confirmFor(goneSpec({ reason: 'Sold' }), [t('a', home), t('b', lent), t('c', gone)]);
		expect(c.headline).toBe('2 marked gone · 1 already gone: skipped');
		expect(c.lines).toEqual(['1 is lent out: its loan ends.']);
		expect(c.button).toBe('Mark gone 2');
	});
});

describe('confirmFor Lend', () => {
	it('switches, brings back and skips the ones already lent to that Borrower', () => {
		const lentTo = (name: string): BulkTarget['state'] =>
			({
				status: 'lent',
				loan: { lentTo: name },
			}) as BulkTarget['state'];
		const c = confirmFor(lendSpec({ borrower: 'Jonas' }), [
			t('a', home),
			t('b', lentTo('Anna')),
			t('c', lentTo(' jonas ')),
			t('d', gone),
		]);
		expect(c.headline).toBe('3 lent to Jonas · 1 already lent to Jonas: skipped');
		expect(c.lines).toEqual([
			'1 is lent to someone else: it switches.',
			'1 is gone: it comes back.',
		]);
		expect(c.button).toBe('Lend 3');
	});
});

describe('tag actions', () => {
	const tagged = (id: string, ...tags: string[]): BulkTarget => ({
		...t(id, home),
		tags: tags.map((name) => ({ id: name.toLowerCase(), name })),
	});
	const kitchen = { id: 'kitchen', name: 'Kitchen' };

	it('Add tag counts the carriers as skipped', () => {
		const spec = addTagSpec(kitchen);
		expect(
			confirmFor(spec, [tagged('a'), tagged('b', 'Kitchen'), tagged('c', 'Kitchen', 'Tools')])
		).toEqual({
			title: 'Add tag Kitchen',
			headline: '3 items · Kitchen',
			lines: ['2 already have it and are skipped.'],
			button: 'Add tag to 3',
		});
	});

	it('Remove tag counts the items without it as skipped', () => {
		const c = confirmFor(removeTagSpec(kitchen), [tagged('a', 'Kitchen'), tagged('b')]);
		expect(c.lines).toEqual(['1 does not have it and is skipped.']);
		expect(c.button).toBe('Remove tag from 2');
	});

	it('lists every tag on the selection with how many items carry it, most first', () => {
		const targets = [
			tagged('a', 'Kitchen', 'Tools'),
			tagged('b', 'Kitchen'),
			tagged('c'),
			tagged('d', 'Attic'),
		];
		expect(tagsOn(targets)).toEqual([
			{ id: 'kitchen', name: 'Kitchen', count: 2 },
			{ id: 'attic', name: 'Attic', count: 1 },
			{ id: 'tools', name: 'Tools', count: 1 },
		]);
	});
});

describe('Mark gone', () => {
	it('carries the whole Gone sheet and says what the button does', () => {
		const input = { reason: 'Given away' as const, date: '2026-02-03', recipient: 'Ben' };
		const spec = goneSpec(input);

		expect(spec).toMatchObject({ kind: 'destination', destination: { kind: 'gone', input } });
		expect(confirmFor(spec, [t('a', home), t('b', lent)]).button).toBe('Mark gone 2');
	});
});

describe('Dismiss', () => {
	it("names the batch with the list kind's reason and confirms the count", () => {
		const spec = dismissSpec('not_tagged', "Won't tag this");
		expect(spec.name).toBe("Dismiss · Won't tag this");
		const c = confirmFor(spec, [t('a', home), t('b', home)]);
		expect(c).toMatchObject({
			title: "Dismiss · Won't tag this",
			headline: '2 items',
			button: 'Dismiss 2',
		});
	});
});
