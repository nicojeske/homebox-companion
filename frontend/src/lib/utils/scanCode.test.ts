import { describe, expect, it } from 'vitest';
import { parseScannedCode } from './scanCode';
import cases from './barcodeCases.json';

describe('parseScannedCode', () => {
	describe('legacy URL tags', () => {
		it('parses a location URL', () => {
			expect(parseScannedCode('https://homebox.example.com/location/abc-123')).toEqual({
				kind: 'location',
				locationId: 'abc-123',
			});
		});

		it('parses a location URL with a trailing slash', () => {
			expect(parseScannedCode('https://homebox.example.com/location/abc-123/')).toEqual({
				kind: 'location',
				locationId: 'abc-123',
			});
		});

		it('terminates a location URL at a query string', () => {
			expect(
				parseScannedCode('https://homebox.example.com/location/abc-123?utm_source=qr')
			).toEqual({
				kind: 'location',
				locationId: 'abc-123',
			});
		});

		it('terminates a location URL at a hash fragment', () => {
			expect(parseScannedCode('https://homebox.example.com/location/abc-123#section')).toEqual({
				kind: 'location',
				locationId: 'abc-123',
			});
		});

		it('parses an asset URL', () => {
			expect(parseScannedCode('https://homebox.example.com/a/000-042')).toEqual({
				kind: 'asset',
				assetId: '000-042',
			});
		});

		it('reads an asset URL whose ID is no number as unknown text (Search with it)', () => {
			const raw = 'https://homebox.example.com/a/b';
			expect(parseScannedCode(raw)).toEqual({ kind: 'unknown', raw });
		});

		it('terminates an asset URL at a query string', () => {
			expect(parseScannedCode('https://homebox.example.com/a/000-042?ref=printed')).toEqual({
				kind: 'asset',
				assetId: '000-042',
			});
		});
	});

	describe('compact asset tags', () => {
		it('parses a{digits} and formats it as %03d-%03d', () => {
			expect(parseScannedCode('a123123')).toEqual({ kind: 'asset', assetId: '123-123' });
		});

		it('zero-pads a small numeric id', () => {
			expect(parseScannedCode('a85')).toEqual({ kind: 'asset', assetId: '000-085' });
		});

		it('is case-insensitive', () => {
			expect(parseScannedCode('A123')).toEqual({ kind: 'asset', assetId: '000-123' });
		});

		it('accepts an already-dashed id and reformats it', () => {
			expect(parseScannedCode('a123-123')).toEqual({ kind: 'asset', assetId: '123-123' });
		});

		it('accepts a space between the tag letter and the digits', () => {
			expect(parseScannedCode('a 123123')).toEqual({ kind: 'asset', assetId: '123-123' });
		});

		it('trims surrounding whitespace before matching', () => {
			expect(parseScannedCode('  a123123  ')).toEqual({ kind: 'asset', assetId: '123-123' });
		});
	});

	describe('bare printed asset ids (no "a" prefix)', () => {
		it('parses an already-formatted %03d-%03d id', () => {
			expect(parseScannedCode('001-110')).toEqual({ kind: 'asset', assetId: '001-110' });
		});

		it('zero-pads a short dashed id', () => {
			expect(parseScannedCode('1-110')).toEqual({ kind: 'asset', assetId: '001-110' });
		});

		it('accepts spaces around the dash', () => {
			expect(parseScannedCode('001 - 110')).toEqual({ kind: 'asset', assetId: '001-110' });
		});

		it('does not treat a bare number with no dash as an asset id', () => {
			expect(parseScannedCode('1110')).toEqual({ kind: 'unknown', raw: '1110' });
		});

		it('does not mistake a year range for an asset id', () => {
			expect(parseScannedCode('2024-2025')).toEqual({ kind: 'unknown', raw: '2024-2025' });
		});

		it('does not match non-numeric text containing a dash', () => {
			expect(parseScannedCode('abc-def')).toEqual({ kind: 'unknown', raw: 'abc-def' });
		});
	});

	describe('compact location tags', () => {
		const uuid = '123e4567-e89b-12d3-a456-426614174000';

		it('parses l<uuid> with no separator', () => {
			expect(parseScannedCode(`l${uuid}`)).toEqual({ kind: 'location', locationId: uuid });
		});

		it('parses l-<uuid> with a dash separator', () => {
			expect(parseScannedCode(`l-${uuid}`)).toEqual({ kind: 'location', locationId: uuid });
		});

		it('parses l <uuid> with a space separator', () => {
			expect(parseScannedCode(`l ${uuid}`)).toEqual({ kind: 'location', locationId: uuid });
		});

		it('is case-insensitive', () => {
			expect(parseScannedCode(`L${uuid.toUpperCase()}`)).toEqual({
				kind: 'location',
				locationId: uuid.toUpperCase(),
			});
		});

		it('rejects a non-canonical UUID shape', () => {
			expect(parseScannedCode('labcd1234')).toEqual({ kind: 'unknown', raw: 'labcd1234' });
		});
	});

	describe('unknown fallthrough', () => {
		it('returns the trimmed raw text for unrecognised input', () => {
			expect(parseScannedCode('  some random barcode value  ')).toEqual({
				kind: 'unknown',
				raw: 'some random barcode value',
			});
		});

		it('returns unknown for a non-Homebox URL', () => {
			expect(parseScannedCode('https://example.com/some/other/path')).toEqual({
				kind: 'unknown',
				raw: 'https://example.com/some/other/path',
			});
		});
	});
});

describe('asset ID forms', () => {
	it.each([
		['a1281', '001-281'],
		['a1-281', '001-281'],
		['a001281', '001-281'],
		['001-281', '001-281'],
		['https://hb.example.com/a/001-281', '001-281'],
		['https://hb.example.com/a/1281', '001-281'],
	])('%s -> %s', (input, assetId) => {
		expect(parseScannedCode(input)).toEqual({ kind: 'asset', assetId });
	});
});

describe('entity URL', () => {
	const uuid = '123e4567-e89b-12d3-a456-426614174000';

	it('parses /item/{uuid}', () => {
		const url = `https://hb.example.com/item/${uuid}`;
		expect(parseScannedCode(url)).toEqual({ kind: 'entity', entityId: uuid, raw: url });
	});

	it('terminates at a query string', () => {
		expect(parseScannedCode(`https://hb.example.com/item/${uuid}?x=1`)).toMatchObject({
			kind: 'entity',
			entityId: uuid,
		});
	});

	it('rejects a non-UUID id', () => {
		expect(parseScannedCode('https://hb.example.com/item/abc').kind).toBe('unknown');
	});
});

describe('product barcodes', () => {
	it('EAN-13 with a valid check digit keeps its digits', () => {
		expect(parseScannedCode('4006381333931')).toEqual({
			kind: 'barcode',
			gtin: '4006381333931',
			format: 'ean13',
			raw: '4006381333931',
		});
	});

	it('UPC-A is zero-prefixed to GTIN-13', () => {
		expect(parseScannedCode('036000291452')).toEqual({
			kind: 'barcode',
			gtin: '0036000291452',
			format: 'upca',
			raw: '036000291452',
		});
	});

	it('EAN-8 stays 8 digits', () => {
		expect(parseScannedCode('96385074')).toEqual({
			kind: 'barcode',
			gtin: '96385074',
			format: 'ean8',
			raw: '96385074',
		});
	});

	it.each([
		// by the last body digit: 3, 4, 5-9, 0-2, and number system 1
		['01234531', '0012300000451'],
		['01234543', '0012340000053'],
		['01234558', '0012345000058'],
		['11234593', '0112345000093'],
		['01234505', '0012000003455'],
		['01234589', '0012345000089'],
		['11234579', '0112345000079'],
	])('UPC-E %s expands to GTIN-13 %s', (upce, gtin) => {
		expect(parseScannedCode(upce)).toEqual({ kind: 'barcode', gtin, format: 'upce', raw: upce });
	});

	it('expands the well-known UPC-E 04252614 to UPC-A 042100005264', () => {
		expect(parseScannedCode('04252614')).toEqual({
			kind: 'barcode',
			gtin: '0042100005264',
			format: 'upce',
			raw: '04252614',
		});
	});

	it('rejects UPC-E with number system 2', () => {
		expect(parseScannedCode('24252615').kind).toBe('unknown');
	});

	it.each(['4006381333932', '036000291453', '96385075', '1110', '123456', '12345678901234'])(
		'a bare number failing the check (%s) is unknown text',
		(n) => {
			expect(parseScannedCode(n)).toEqual({ kind: 'unknown', raw: n });
		}
	);

	it('trims whitespace around a barcode', () => {
		expect(parseScannedCode(' 4006381333931 ').kind).toBe('barcode');
	});
});

// Shared with the server's tests/test_product_barcodes.py, so both read a code the same way.
describe('product barcodes: the shared cases', () => {
	it.each(cases.normalise)('$input reads as $gtin ($note)', ({ input, gtin }) => {
		const code = parseScannedCode(input);
		expect(code.kind === 'barcode' && code.gtin).toBe(gtin);
	});

	it.each(cases.notBarcode)('$input is not a product barcode ($note)', ({ input }) => {
		expect(parseScannedCode(input).kind).not.toBe('barcode');
	});
});
