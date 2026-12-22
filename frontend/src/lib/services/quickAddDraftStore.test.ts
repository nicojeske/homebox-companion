import { describe, expect, it } from 'vitest';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { summaryOf } from './quickAddDraftStore';

const draft = (form: QuickAddForm, photos: File[] = []) => ({
	form: form.snapshot(),
	photos,
	updatedAt: 5,
});

describe("summaryOf: what Home's Resume draft card gets", () => {
	it('is nothing for a draft that only remembers a location', () => {
		const form = new QuickAddForm();
		form.setLocation({ id: 'l', path: 'Garage' }, null);
		expect(summaryOf(draft(form))).toBeNull();
	});

	it('is there once the draft holds a field or a photo', () => {
		const typed = new QuickAddForm();
		typed.type('description', 'red');
		expect(summaryOf(draft(typed))).toEqual({ name: '', photo: null, updatedAt: 5 });
		const photo = new File(['x'], '1.jpg');
		expect(summaryOf(draft(new QuickAddForm(), [photo]))?.photo).toBe(photo);
	});
});
