import { describe, expect, it } from 'vitest';
import { splitTagNumbers } from './tagNumberText';

describe('splitTagNumbers', () => {
	it('picks the tag numbers out of a sentence, so they can be kept whole', () => {
		expect(splitTagNumbers('Printing 001-281 and 001-282 failed')).toEqual([
			{ text: 'Printing ', tagNumber: false },
			{ text: '001-281', tagNumber: true },
			{ text: ' and ', tagNumber: false },
			{ text: '001-282', tagNumber: true },
			{ text: ' failed', tagNumber: false },
		]);
	});

	it('leaves text without tag numbers as one piece', () => {
		expect(splitTagNumbers('Item saved')).toEqual([{ text: 'Item saved', tagNumber: false }]);
		expect(splitTagNumbers('')).toEqual([]);
	});
});
