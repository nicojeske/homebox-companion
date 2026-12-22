import { describe, expect, it, vi } from 'vitest';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPrintTag, type QuickAddPrintTagDeps } from './quickAddPrintTag.svelte';
import { TagPrintError, type TagPair } from './tagPrint.svelte';

function setup(overrides: Partial<QuickAddPrintTagDeps> = {}) {
	const form = new QuickAddForm();
	const toasts: { message: string; action?: unknown }[] = [];
	const deps: QuickAddPrintTagDeps = {
		reserve: vi.fn(async () => [1281, 1282]),
		print: vi.fn(async (pairs) => ({ pairs: await pairs, printerName: 'P' })),
		reprintLastAction: () => ({ label: 'Reprint last', run: () => {} }),
		printed: vi.fn(),
		notify: (message, action) => toasts.push({ message, action }),
		...overrides,
	};
	return { form, deps, toasts, tag: new QuickAddPrintTag(form, deps) };
}

describe('Print tag in Quick-add', () => {
	it('puts the first reserved number in the field as Printed and toasts with Reprint last', async () => {
		const { form, tag, toasts, deps } = setup();
		expect(await tag.print()).toBe(true);
		expect(deps.reserve).toHaveBeenCalledWith(2);
		const field = form.field('assetTag');
		expect(field.value).toBe('001-281');
		expect(field.source).toBe('printed');
		expect(deps.printed).toHaveBeenCalledTimes(1);
		expect(toasts[0].message).toBe('Printed 001-281 for this item ·\u00a0spare\u00a0001-282');
		expect(toasts[0].action).toMatchObject({ label: 'Reprint last' });
	});

	it('leaves the next item alone when it started during the print, and says both are spare', async () => {
		let done: () => void = () => {};
		const { form, tag, toasts, deps } = setup({
			print: vi.fn(async (pairs) => {
				await new Promise<void>((r) => (done = r));
				return { pairs: await pairs };
			}),
		});
		const printing = tag.print();
		form.reset();
		tag.cancel();
		done();
		await printing;
		expect(form.field('assetTag').value).toBe('');
		expect(deps.printed).not.toHaveBeenCalled();
		expect(toasts[0].message).toBe('Printed 001-281 and 001-282 · both spare');
	});

	it('is available only while the field is empty', async () => {
		const { form, tag } = setup();
		expect(tag.visible).toBe(true);
		await tag.print();
		expect(tag.visible).toBe(false);
		form.set('assetTag', '', null);
		expect(tag.visible).toBe(true);
	});

	it('leaves the field alone when printing fails', async () => {
		const { form, tag } = setup({
			print: vi.fn(async () => {
				throw new TagPrintError('x', 'prepare', [[1281, 1282]] as TagPair[], 0);
			}),
		});
		expect(await tag.print()).toBe(false);
		expect(form.field('assetTag').value).toBe('');
		expect(tag.isPrinting).toBe(false);
	});

	it('does nothing when the field already holds a number', async () => {
		const { form, tag, deps } = setup();
		form.set('assetTag', '001-044', 'scan');
		expect(await tag.print()).toBe(false);
		expect(deps.reserve).not.toHaveBeenCalled();
	});
});
