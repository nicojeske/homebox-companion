import { describe, expect, it, vi } from 'vitest';
import { refreshAfterChatTool, type ChatToolCaches } from './chatToolRefresh';

function fakeCaches(): ChatToolCaches & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		tags: vi.fn(async () => void calls.push('tags')),
		locations: vi.fn(async () => void calls.push('locations')),
		counts: vi.fn(async () => void calls.push('counts')),
		search: vi.fn(() => void calls.push('search')),
	};
}

describe('refreshAfterChatTool', () => {
	it('re-reads the Cleanup total after any write to an item, tag or location', async () => {
		for (const tool of ['update_item', 'delete_tag', 'create_location', 'mark_gone']) {
			const cleanup = vi.fn(async () => undefined);
			await refreshAfterChatTool(tool, { ...fakeCaches(), cleanup });
			expect(cleanup).toHaveBeenCalledOnce();
		}
	});

	it.each(['lend_item', 'return_item', 'mark_gone', 'undo_gone', 'delete_item'])(
		're-reads the counts and the open search after %s',
		async (tool) => {
			const caches = fakeCaches();
			await refreshAfterChatTool(tool, caches);
			expect(caches.calls.sort()).toEqual(['counts', 'search']);
		}
	);

	it.each(['create_item', 'update_item', 'upload_attachment'])(
		'reruns the open search after %s',
		async (tool) => {
			const caches = fakeCaches();
			await refreshAfterChatTool(tool, caches);
			expect(caches.calls).toEqual(['search']);
		}
	);

	it('reloads the tags after a tag tool and the locations after a location tool', async () => {
		const tags = fakeCaches();
		await refreshAfterChatTool('create_tag', tags);
		expect(tags.calls).toEqual(['tags', 'search']);

		const locations = fakeCaches();
		await refreshAfterChatTool('update_location', locations);
		expect(locations.calls).toEqual(['locations', 'search']);
	});

	it('leaves everything alone after a read-only tool', async () => {
		const caches = fakeCaches();
		await refreshAfterChatTool('search_items', caches);
		expect(caches.calls).toEqual([]);
	});

	it('swallows a failed reload: the approval already went through', async () => {
		const caches = fakeCaches();
		caches.counts = vi.fn().mockRejectedValue(new Error('offline'));
		await expect(refreshAfterChatTool('lend_item', caches)).resolves.toBeUndefined();
		expect(caches.search).toHaveBeenCalled();
	});
});
