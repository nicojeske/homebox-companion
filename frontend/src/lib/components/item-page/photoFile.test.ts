import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getThumbnail: vi.fn() }));
vi.mock('$lib/api', () => ({ items: mocks }));

import { photoFile } from './photoFile';

const photo = (over: Record<string, unknown> = {}) => ({
	id: 'p1',
	title: 'drill.jpg',
	type: 'photo',
	primary: true,
	mimeType: 'image/jpeg',
	createdAt: null,
	...over,
});

describe('the photo file for Crop & rotate', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('fetches the original (no downscaled width) and frees its URL', async () => {
		const revoke = vi.fn();
		mocks.getThumbnail.mockResolvedValue({ url: 'blob:p1', revoke });
		const fetch = vi.fn().mockResolvedValue({
			blob: async () => new Blob(['jpeg bytes'], { type: 'image/png' }),
		});
		vi.stubGlobal('fetch', fetch);

		const file = await photoFile('i1', photo());

		expect(mocks.getThumbnail).toHaveBeenCalledWith('i1', 'p1');
		expect(fetch).toHaveBeenCalledWith('blob:p1');
		expect(file.name).toBe('drill.jpg');
		expect(file.type).toBe('image/png');
		expect(await file.text()).toBe('jpeg bytes');
		expect(revoke).toHaveBeenCalled();
	});

	it('falls back to the photo type and a plain name', async () => {
		mocks.getThumbnail.mockResolvedValue({ url: 'blob:p1', revoke: () => {} });
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: async () => new Blob(['x']) }));

		const file = await photoFile('i1', photo({ title: '', mimeType: 'image/webp' }));

		expect(file.name).toBe('photo.jpg');
		expect(file.type).toBe('image/webp');
	});
});
