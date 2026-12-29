import { describe, expect, it } from 'vitest';
import { QuickAddForm } from './quickAddForm.svelte';

/** Homebox's limits per field (#213 A6): typed, AI and lookup values all obey them. */
describe('field limits', () => {
	it.each([
		['name', 255],
		['manufacturer', 255],
		['model', 255],
		['serial', 255],
		['purchasedFrom', 255],
		['description', 1000],
		['notes', 1000],
	] as const)('%s holds %i characters, however they get there', (name, limit) => {
		const form = new QuickAddForm();
		const long = 'x'.repeat(limit + 50);

		form.type(name, long);
		expect(form.field(name).value).toHaveLength(limit);
		form.reset();
		form.fill(name, long, 'ai');
		expect(form.field(name).value).toHaveLength(limit);
		form.reset();
		form.set(name, long, 'scan');
		expect(form.field(name).value).toHaveLength(limit);
	});

	it('counts bytes as Homebox does, without cutting a character in half', () => {
		const form = new QuickAddForm();
		form.type('model', 'ü'.repeat(200));
		expect(form.field('model').value).toBe('ü'.repeat(127));
		form.type('purchasedFrom', 'ü'.repeat(200));
		expect(form.field('purchasedFrom').value).toHaveLength(200);
	});
});
