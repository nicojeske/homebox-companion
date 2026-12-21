import { describe, expect, it } from 'vitest';
import type { ItemDetail } from '$lib/types';
import {
	canFillFromPhotos,
	emptyFillFields,
	fillPhotoCount,
	openTagSuggestions,
	replacementRows,
	rowSuggestions,
} from './photoFill';

const photo = (id: string) => ({
	id,
	title: id,
	type: 'photo',
	primary: false,
	mimeType: 'image/jpeg',
	createdAt: null,
});

const ITEM = {
	description: '',
	manufacturer: 'Makita',
	modelNumber: null,
	serialNumber: null,
	purchasePrice: 0,
	purchaseFrom: null,
	notes: null,
	tags: [],
	attachments: [photo('a')],
} as unknown as ItemDetail;

const none = {
	description: null,
	manufacturer: null,
	modelNumber: null,
	serialNumber: null,
	purchasePrice: null,
	purchaseFrom: null,
	notes: null,
	tags: [],
};

describe('photoFill', () => {
	it('counts photos only, capped at four', () => {
		const many = [1, 2, 3, 4, 5, 6].map((n) => photo(String(n)));
		const item = { ...ITEM, attachments: [{ ...photo('x'), type: 'attachment' }, ...many] };
		expect(fillPhotoCount(item)).toBe(4);
	});

	it('lists the empty fields, a price of 0 and no tags included', () => {
		expect(emptyFillFields(ITEM)).toEqual([
			'description',
			'modelNumber',
			'serialNumber',
			'purchasePrice',
			'purchaseFrom',
			'notes',
			'tags',
		]);
	});

	it('can suggest from photos whenever there is a photo, even with nothing empty', () => {
		expect(canFillFromPhotos(ITEM)).toBe(true);
		expect(canFillFromPhotos({ ...ITEM, attachments: [] })).toBe(false);
		const full = {
			...ITEM,
			description: 'd',
			modelNumber: 'm',
			serialNumber: 's',
			purchasePrice: 3,
			purchaseFrom: 'f',
			notes: 'n',
			tags: [{ id: 't', name: 'Tools' }],
		};
		expect(canFillFromPhotos(full)).toBe(true);
	});

	it('turns row suggestions into input text', () => {
		expect(
			rowSuggestions({ ...none, modelNumber: ' GSR 12 ', purchasePrice: 59.9, notes: '' })
		).toEqual({ modelNumber: 'GSR 12', purchasePrice: '59.90' });
	});

	it('drops suggested Tags the item carries (normalised)', () => {
		const item = { ...ITEM, tags: [{ id: 't', name: 'Power-Tools' }] };
		expect(openTagSuggestions(['power tools', 'Garage'], item)).toEqual(['Garage']);
	});

	it('turns replacements into row key -> new text, dropping empty ones', () => {
		expect(
			replacementRows({
				name: ' Drill ',
				manufacturer: null,
				modelNumber: 'GSR 12',
				description: '',
			})
		).toEqual({ name: 'Drill', modelNumber: 'GSR 12' });
	});
});
