import bwipjs from 'bwip-js/node';
import { describe, expect, it } from 'vitest';
import { dataMatrixModules, renderDataMatrix } from './dataMatrix';
import { compactForm } from './tagNumber';

const modulesFor = (tag: string) =>
	dataMatrixModules(compactForm(parseInt(tag.replace('-', ''), 10)));

describe('Data Matrix', () => {
	it('is 10x10 modules up to 009-999', () => {
		for (const tag of ['000-000', '000-001', '001-281', '005-500', '009-999']) {
			expect(modulesFor(tag)).toBe(10);
		}
	});

	it('is 12x12 modules from 010-000 up', () => {
		for (const tag of ['010-000', '123-456', '500-000', '998-999']) {
			expect(modulesFor(tag)).toBe(12);
		}
	});

	it('draws 5 dots per module and matches the reference module grid', () => {
		for (const text of ['a0', 'a1281', 'a9999', 'a10000', 'a500123', 'a998999']) {
			const [reference] = bwipjs.raw({ bcid: 'datamatrix', text }) as Array<{
				pixs: number[];
				pixx: number;
				pixy: number;
			}>;
			const bitmap = renderDataMatrix(text, 5);
			expect(bitmap.width).toBe(reference.pixx * 5);
			expect(bitmap.height).toBe(reference.pixy * 5);
			for (let y = 0; y < bitmap.height; y++) {
				for (let x = 0; x < bitmap.width; x++) {
					const module = reference.pixs[Math.floor(y / 5) * reference.pixx + Math.floor(x / 5)];
					expect(bitmap.get(x, y)).toBe(module ? 1 : 0);
				}
			}
		}
	});
});
