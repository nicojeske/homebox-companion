import { describe, expect, it, vi } from 'vitest';

const getThumbnail = vi.hoisted(() => vi.fn());
vi.mock('$lib/api/items', () => ({ items: { getThumbnail } }));

import { resetThumbnails, thumbnailUrl } from './thumbnails.svelte';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('thumbnails', () => {
	it('sign-out revokes every blob URL and forgets them, so the next user loads their own', async () => {
		const revoke = vi.fn();
		getThumbnail.mockResolvedValue({ url: 'blob:first', revoke });

		expect(thumbnailUrl('item-1', 'photo-1')).toBeNull();
		await flush();
		expect(thumbnailUrl('item-1', 'photo-1')).toBe('blob:first');

		resetThumbnails();

		expect(revoke).toHaveBeenCalledTimes(1);
		getThumbnail.mockResolvedValue({ url: 'blob:second', revoke: vi.fn() });
		expect(thumbnailUrl('item-1', 'photo-1')).toBeNull();
		await flush();
		expect(thumbnailUrl('item-1', 'photo-1')).toBe('blob:second');
		expect(getThumbnail).toHaveBeenCalledTimes(2);
	});
});
