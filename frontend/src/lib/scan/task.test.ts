import { describe, expect, it } from 'vitest';
import { parseScannedCode } from '$lib/utils/scanCode';
import { foreignCodeMessage, taskStripText } from './task';

const msg = (raw: string, label: string) => foreignCodeMessage(parseScannedCode(raw), raw, label);

describe('foreignCodeMessage', () => {
	it('names a product barcode by its GTIN-13 and the task in lower case', () => {
		expect(msg('4006381333931', 'Moving')).toBe(
			"That's a product barcode (4006381333931): not used while moving"
		);
	});

	it('names an asset tag by its asset ID', () => {
		expect(msg('a1281', 'Adding')).toBe("That's an asset tag (001-281): not used while adding");
	});

	it('names a location tag without its long ID', () => {
		expect(msg('https://hb.example/location/0b9f5c1e-1234-4000-8000-00000000abcd', 'Adding')).toBe(
			"That's a location tag: not used while adding"
		);
	});

	it('names an entity label without its long ID', () => {
		expect(msg('https://hb.example/item/0b9f5c1e-1234-4000-8000-00000000abcd', 'Adding')).toBe(
			"That's an item or location label: not used while adding"
		);
	});

	it('quotes unknown text, shortened when long', () => {
		expect(msg('hello shelf', 'Moving')).toBe(
			'"hello shelf" is not a code this app knows: not used while moving'
		);
		const long = 'x'.repeat(60);
		expect(msg(long, 'Moving')).toBe(
			`"${'x'.repeat(31)}…" is not a code this app knows: not used while moving`
		);
	});
});

describe('taskStripText', () => {
	it('says scans go to the task', () => {
		expect(taskStripText('Moving')).toBe('Moving: scans go to this task');
	});

	it('says scans go to the field for a task that is one field', () => {
		expect(taskStripText('Editing', 'field')).toBe('Editing: scans go to this field');
	});
});
