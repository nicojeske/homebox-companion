import { describe, expect, it } from 'vitest';
import { confirmFor, goneSpec, moveSpec, type BulkTarget } from './bulkActions';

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

describe('Mark gone', () => {
	it('carries the whole Gone sheet and says what the button does', () => {
		const input = { reason: 'Given away' as const, date: '2026-02-03', recipient: 'Ben' };
		const spec = goneSpec(input);

		expect(spec).toMatchObject({ kind: 'destination', destination: { kind: 'gone', input } });
		expect(confirmFor(spec, [t('a', home), t('b', lent)]).button).toBe('Mark gone 2');
	});
});
