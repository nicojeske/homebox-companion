import { describe, expect, it } from 'vitest';
import { buildCards } from './cards.svelte';
import { plausibleBox, thumbCrop } from './thumbBox';
import { newTile } from './tiles';

describe('the AI box for a thumbnail', () => {
	it('keeps a believable box and drops the rest', () => {
		expect(plausibleBox([0.1, 0.2, 0.5, 0.6])).toEqual([0.1, 0.2, 0.5, 0.6]);
		for (const bad of [
			null,
			[0.1, 0.2, 0.5],
			[0, 0, 1, 1], // the whole photo
			[0.5, 0.2, 0.1, 0.6], // inside out
			[0.1, 0.1, 0.11, 0.5], // a sliver
			[100, 200, 500, 600], // not fractions
		]) {
			expect(plausibleBox(bad)).toBeNull();
		}
	});

	it('frames the square around the box, inside the photo', () => {
		// 1000 × 500, box 200px square at x 400, y 100: a 220px square around it.
		const crop = thumbCrop([0.4, 0.2, 0.6, 0.6], 1000, 500)!;
		expect(crop.width).toBeCloseTo((1000 / 220) * 100);
		expect(crop.left).toBeCloseTo((-390 / 220) * 100);
		expect(crop.top).toBeCloseTo((-90 / 220) * 100);
		// At the edge it does not run off the photo.
		expect(thumbCrop([0, 0, 0.2, 0.2], 1000, 1000)!.left).toBe(0);
		expect(thumbCrop([0, 0, 0.2, 0.2], 0, 0)).toBeNull();
	});

	it('only cards of a several-things photo take it, and the photo stays the whole one', () => {
		const ctx = {
			location: { id: 'l', path: 'Garage' },
			lookup: null,
			knownTags: [],
			defaultTag: null,
		};
		const item = { name: 'Saw', quantity: 1, box: [0.1, 0.1, 0.4, 0.4] };
		const [several] = buildCards([item], {
			...ctx,
			tile: { ...newTile('t', 'p'), kind: 'several' },
		});
		expect(several.thumbBox).toEqual([0.1, 0.1, 0.4, 0.4]);
		expect(several.photoIds).toEqual(['p']);
		const [one] = buildCards([item], { ...ctx, tile: newTile('t', 'p') });
		expect(one.thumbBox).toBeUndefined();
	});
});
