import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';

const mocks = vi.hoisted(() => ({ items: vi.fn(), lookup: vi.fn() }));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: mocks.items, lookup: mocks.lookup } }));

import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';

const EAN = '4006381333931';
const hit = (title = 'Stabilo Point 88'): BarcodeLookup => ({
	code: EAN,
	status: 'hit',
	product: { title, brand: 'STABILO', image_url: null, category: null, model: '88/57' },
	cached: false,
	looked_up_at: '2026-12-21T10:00:00Z',
});

function setup() {
	const form = new QuickAddForm();
	const matches = vi.fn();
	const notes: { message: string; undo?: () => void }[] = [];
	const flow = new QuickAddBarcode(form, matches, (message, undo) => notes.push({ message, undo }));
	return { form, matches, notes, flow };
}

beforeEach(() => {
	mocks.items.mockReset().mockResolvedValue({ code: EAN, items: [] });
	mocks.lookup.mockReset().mockResolvedValue(hit());
});

describe('QuickAddBarcode: typing a code into Product barcode', () => {
	it('looks up a check-digit-valid EAN, stores it normalised and fills the form', async () => {
		const { form, flow } = setup();
		form.type('barcode', ' 4006381333931 ');
		await flow.commit();
		expect(mocks.lookup).toHaveBeenCalledWith(EAN, expect.anything());
		expect(form.field('barcode').value).toBe(EAN);
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'lookup' });
	});

	it('does nothing for a wrong check digit or text', async () => {
		const { form, flow } = setup();
		form.type('barcode', '4006381333932');
		await flow.commit();
		form.type('barcode', 'abc');
		await flow.commit();
		expect(mocks.items).not.toHaveBeenCalled();
		expect(mocks.lookup).not.toHaveBeenCalled();
		expect(form.lookup).toBeNull();
	});

	it('does not look the same code up twice when leaving the field again', async () => {
		const { form, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		await flow.commit();
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
	});
});

describe('QuickAddBarcode: the exact match', () => {
	const match = {
		id: 'i1',
		name: 'Pens',
		assetId: '000-001',
		thumbnailId: null,
		archived: true,
		path: [{ id: 'l', name: 'Desk' }],
	};

	it('hands the matches to the duplicate sheet at once and waits with the lookup', async () => {
		mocks.items.mockResolvedValue({ code: EAN, items: [match] });
		const { form, matches, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		expect(matches).toHaveBeenCalledWith([
			expect.objectContaining({ id: 'i1', name: 'Pens', reasons: ['barcode'] }),
		]);
		expect(mocks.lookup).not.toHaveBeenCalled();
		await flow.run(EAN, { skipMatch: true });
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
	});

	it('goes on with the lookup when the match call fails', async () => {
		mocks.items.mockRejectedValue(new Error('offline'));
		const { form, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		expect(form.field('name').value).toBe('Stabilo Point 88');
	});
});

describe('QuickAddBarcode: when the lookup says no', () => {
	it.each(['miss', 'limit_reached'] as const)(
		'%s keeps the barcode and the form typeable',
		async (status) => {
			mocks.lookup.mockResolvedValue({ ...hit(), status, product: null });
			const { form, flow } = setup();
			form.type('barcode', EAN);
			await flow.commit();
			expect(form.lookup?.status).toBe(status);
			expect(form.field('barcode').value).toBe(EAN);
			expect(form.field('name').value).toBe('');
		}
	);

	it('no network becomes an error card, not a throw', async () => {
		mocks.lookup.mockRejectedValue(new Error('Failed to fetch'));
		const { form, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		expect(form.lookup).toMatchObject({ code: EAN, status: 'error', product: null });
		expect(form.field('barcode').value).toBe(EAN);
		expect(flow.loading).toBe(false);
	});
});

describe('QuickAddBarcode: Look up again', () => {
	it('asks the server to skip its cache and replaces the Lookup pill', async () => {
		const { form, flow } = setup();
		form.type('name', 'Marker');
		form.type('barcode', EAN);
		await flow.commit();
		mocks.lookup.mockResolvedValue(hit('Newer title'));
		await flow.again();
		expect(mocks.lookup).toHaveBeenLastCalledWith(EAN, expect.objectContaining({ refresh: true }));
		expect(form.field('name').pills).toEqual([{ source: 'lookup', value: 'Newer title' }]);
		expect(mocks.items).toHaveBeenCalledTimes(1);
	});
});

describe('QuickAddBarcode: typing a different code over a looked up one', () => {
	const OTHER = '5901234123457';

	it('takes back what the old lookup filled and toasts old to new, like a scan', async () => {
		const { form, notes, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		mocks.lookup.mockResolvedValue({ ...hit('Edding 3000'), code: OTHER });
		form.type('barcode', OTHER);
		await flow.commit();
		expect(form.field('name')).toMatchObject({ value: 'Edding 3000', source: 'lookup' });
		expect(notes[0].message).toBe(`Product barcode: ${EAN} → ${OTHER}`);
	});

	it('keeps a name the person edited and offers the new answer as a pill', async () => {
		const { form, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		form.type('name', 'My marker');
		mocks.lookup.mockResolvedValue({ ...hit('Edding 3000'), code: OTHER });
		form.type('barcode', OTHER);
		await flow.commit();
		expect(form.field('name').value).toBe('My marker');
		expect(form.field('name').pills).toEqual([{ source: 'lookup', value: 'Edding 3000' }]);
	});

	it('Undo puts the old barcode and its lookup values back', async () => {
		const { form, notes, flow } = setup();
		form.type('barcode', EAN);
		await flow.commit();
		mocks.lookup.mockResolvedValue({ ...hit('Edding 3000'), code: OTHER });
		form.type('barcode', OTHER);
		await flow.commit();
		notes[0].undo?.();
		expect(form.field('barcode').value).toBe(EAN);
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'lookup' });
	});
});

describe('QuickAddBarcode: an invalid typed code', () => {
	it('shows an inline error naming the check digit, until the text changes', async () => {
		const { form, flow } = setup();
		form.type('barcode', '4006381333932');
		await flow.commit();
		expect(flow.error).toBe('Check digit is wrong');
		form.type('barcode', '4006381333931');
		expect(flow.error).toBeNull();
	});

	it('says it is no EAN or UPC for other text, and nothing for an empty field', async () => {
		const { form, flow } = setup();
		form.type('barcode', 'abc');
		await flow.commit();
		expect(flow.error).toBe('Not an EAN or UPC barcode');
		form.type('barcode', '');
		await flow.commit();
		expect(flow.error).toBeNull();
	});

	it('validate() tells Save whether the field is fine', async () => {
		const { form, flow } = setup();
		expect(flow.validate()).toBe(true);
		form.type('barcode', 'abc');
		expect(flow.validate()).toBe(false);
		expect(flow.error).not.toBeNull();
	});
});
