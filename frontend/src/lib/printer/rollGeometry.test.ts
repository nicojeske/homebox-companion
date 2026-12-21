import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLL, DEFAULT_ROLL_SETTINGS, rollGeometry } from './rollGeometry';

describe('roll settings', () => {
	it('default to the spec values: x-offset 58, gap 16, row height 75, density 6, speed 1', () => {
		expect(DEFAULT_ROLL_SETTINGS).toEqual({
			x_offset: 58,
			gap: 16,
			row_height: 75,
			density: 6,
			speed: 1,
		});
		expect(DEFAULT_ROLL).toEqual({ offset: 58, gap: 16, height: 75 });
	});

	it('give the renderer its geometry from the server roll settings', () => {
		expect(rollGeometry({ x_offset: 40, gap: 20, row_height: 80, density: 9, speed: 2 })).toEqual({
			offset: 40,
			gap: 20,
			height: 80,
		});
	});
});
