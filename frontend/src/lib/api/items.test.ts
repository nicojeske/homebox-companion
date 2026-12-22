import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { items } from './items';

afterEach(() => vi.unstubAllGlobals());

describe('getAttachmentBlob', () => {
	it("fetches the attachment's original file (no downscaled width) as a Blob", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(
				new Response(new Blob(['jpeg bytes'], { type: 'image/jpeg' }), { status: 200 })
			);
		vi.stubGlobal('fetch', fetchMock);

		const blob = await items.getAttachmentBlob('i1', 'p1');

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toBe('/api/items/i1/attachments/p1');
		expect(blob.type).toBe('image/jpeg');
		expect(await blob.text()).toBe('jpeg bytes');
	});

	it('throws an ApiError when the server refuses', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('gone', { status: 404 })));

		await expect(items.getAttachmentBlob('i1', 'p1')).rejects.toBeInstanceOf(ApiError);
	});
});
