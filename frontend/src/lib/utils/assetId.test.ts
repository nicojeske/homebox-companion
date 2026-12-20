import { describe, expect, it } from 'vitest';
import { compactAssetId, formatAssetId, isTagged } from './assetId';
// Shared with the server's tests/test_asset_id_rule.py so both isTagged helpers agree.
import cases from './assetIdCases.json';

describe('isTagged', () => {
	it.each(cases.isTagged)('$assetId is tagged: $tagged', ({ assetId, tagged }) => {
		expect(isTagged(assetId)).toBe(tagged);
	});
});

describe('formatAssetId', () => {
	it.each(cases.format)('$assetId prints as $dashed', ({ assetId, dashed }) => {
		expect(formatAssetId(assetId)).toBe(dashed);
	});
});

describe('compactAssetId', () => {
	it.each(cases.format)('$assetId encodes as $compact', ({ assetId, compact }) => {
		expect(compactAssetId(assetId)).toBe(compact);
	});
});
