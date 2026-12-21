import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const mocks = vi.hoisted(() => ({ detect: vi.fn() }));
vi.mock('$lib/api/vision', () => ({ vision: { detect: mocks.detect } }));

import { QuickAddAi } from './quickAddAi.svelte';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const answer = () => ({
	items: [{ name: 'Pen', quantity: 1 }],
	message: '',
	compressed_images: [],
});

function setup() {
	const photos = new QuickAddPhotos();
	return { photos, ai: new QuickAddAi(new QuickAddForm(), photos) };
}

beforeEach(() => mocks.detect.mockReset().mockResolvedValue(answer()));

describe('QuickAddAi: watching the photos', () => {
	it('does not run for photos that came back with a restored draft (settle)', async () => {
		const { ai, photos } = setup();
		const stop = ai.watch(() => true);
		photos.restore([photo('a.jpg')]);
		ai.settle();
		flushSync();
		await Promise.resolve();
		expect(mocks.detect).not.toHaveBeenCalled();
		stop();
	});

	it('runs when a photo is added or removed, not when the primary changes or while paused', async () => {
		const { ai, photos } = setup();
		let paused = false;
		const stop = ai.watch(() => !paused);
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(1));
		photos.makePrimary(photos.items[1].id);
		flushSync();
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		paused = true;
		photos.clear();
		flushSync();
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		stop();
	});
});
