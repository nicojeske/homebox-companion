import { describe, expect, it } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import { pathLine, tagPageView } from './tagPage';

function holder(id: string, path: string[] = []): EntityHolder {
	return {
		id,
		name: id,
		isLocation: false,
		archived: false,
		assetId: '001-044',
		thumbnailId: null,
		path: path.map((name, i) => ({ id: `p${i}`, name })),
	};
}

describe('tagPageView', () => {
	it('is the shared form for two or more holders', () => {
		const holders = [holder('a'), holder('b')];
		expect(tagPageView('001-044', holders, 1_500)).toEqual({
			view: 'shared',
			assetId: '001-044',
			holders,
		});
	});

	it('hands one holder over to its own page', () => {
		expect(tagPageView('001-044', [holder('a')], 1_500)).toMatchObject({ view: 'holder' });
	});

	it('is the spare page for a printed number on nothing', () => {
		expect(tagPageView('001-312', [], 1_500)).toEqual({ view: 'spare', assetId: '001-312' });
	});

	it('says what a number on nothing is when it is not a spare tag', () => {
		expect(tagPageView('999-123', [], 1_500)).toMatchObject({
			view: 'not-a-tag',
			why: '999-123 is an automatic asset ID on nothing.',
		});
		expect(tagPageView('500-000', [], 1_500)).toMatchObject({
			why: 'No tag 500-000 has been printed; the next one is 001-500.',
			checkPrinter: true,
		});
		expect(tagPageView('500-000', [], null)).toMatchObject({
			view: 'not-a-tag',
			checkPrinter: true,
		});
		expect(tagPageView('000-000', [], 1_500)).toMatchObject({
			why: '000-000 is not a tag number.',
		});
	});
});

describe('pathLine', () => {
	it('joins the path from the room down', () => {
		expect(pathLine(holder('a', ['Garage', 'Shelf 2']))).toBe('Garage › Shelf 2');
		expect(pathLine(holder('a'))).toBe('');
	});
});
