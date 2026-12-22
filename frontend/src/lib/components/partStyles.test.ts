import { describe, expect, it } from 'vitest';
import { TOUCH_HIT_AREA } from './partStyles';

describe('TOUCH_HIT_AREA', () => {
	it('is laid out from the control itself, never from an ancestor', () => {
		expect(TOUCH_HIT_AREA.split(' ')).toContain('relative');
	});
});
