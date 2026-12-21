import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('$lib/utils/qrUrl', () => ({ resolveQrUrl: vi.fn(async (raw: string) => raw) }));

import { resolveScannedCode } from './scanResolver';
import { resolveQrUrl } from '$lib/utils/qrUrl';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('resolveScannedCode', () => {
	it('resolves via resolveQrUrl before parsing', async () => {
		vi.mocked(resolveQrUrl).mockResolvedValue('https://homebox.example.com/a/000-042');

		const result = await resolveScannedCode('https://short.link/xyz');

		expect(resolveQrUrl).toHaveBeenCalledWith('https://short.link/xyz');
		expect(result).toEqual({ kind: 'asset', assetId: '000-042' });
	});

	it('never throws - falls through to unknown for unrecognised text', async () => {
		vi.mocked(resolveQrUrl).mockResolvedValue('some random barcode');

		await expect(resolveScannedCode('some random barcode')).resolves.toEqual({
			kind: 'unknown',
			raw: 'some random barcode',
		});
	});
});
