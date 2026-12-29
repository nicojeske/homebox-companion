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

	it('runs when a photo is added, not when the primary changes or while paused', async () => {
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

describe('QuickAddAi: removing and undoing', () => {
	async function watched() {
		const form = new QuickAddForm();
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(form, photos);
		const stop = ai.watch(() => true);
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(ai.status).toBe('filled'));
		return { form, photos, ai, stop };
	}

	it('starts no run on a removal or on its Undo', async () => {
		const { photos, ai, stop } = await watched();
		const gone = photos.items[1];
		photos.removeUndoably(gone.id);
		flushSync();
		photos.items.push(gone);
		flushSync();
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		expect(ai.unread).toBe(false);
		stop();
	});

	it('restarts a run still going without the removed photo', async () => {
		mocks.detect.mockImplementationOnce(() => new Promise(() => {}));
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(new QuickAddForm(), photos);
		const stop = ai.watch(() => true);
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(1));
		photos.remove(photos.items[1].id);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(2));
		expect(mocks.detect.mock.calls[1][1].additionalImages).toEqual([]);
		stop();
	});

	it('a cancelled run leaves the photos unread until "Read the photos"', async () => {
		mocks.detect.mockImplementationOnce(() => new Promise(() => {}));
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(new QuickAddForm(), photos);
		const stop = ai.watch(() => true);
		photos.add([photo('a.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(1));
		expect(ai.unread).toBe(false); // while it reads there is nothing to offer
		ai.cancel();
		expect(ai.unread).toBe(true);
		await ai.readPhotos();
		expect(ai.unread).toBe(false);
		expect(photos.readSnapshot()).toEqual([true]);
		stop();
	});

	it('a photo restored as unread is offered, and starts no run by itself', async () => {
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(new QuickAddForm(), photos);
		photos.restore([photo('a.jpg')], { read: [false] });
		const stop = ai.watch(() => true);
		flushSync();
		expect(ai.unread).toBe(true);
		expect(mocks.detect).not.toHaveBeenCalled();
		stop();
	});
});

describe('QuickAddAi: the run a lookup starts', () => {
	const hit = {
		code: '4006381333931',
		status: 'hit' as const,
		product: { title: 'Kettle', brand: 'Bosch', image_url: null, category: null },
		cached: false,
		looked_up_at: null,
	};
	const full = {
		name: 'Kettle',
		quantity: 1,
		description: 'Glass',
		manufacturer: 'Bosch',
		model_number: 'X1',
		serial_number: 'SN9',
	};

	async function readFirst(first: Record<string, unknown>) {
		mocks.detect.mockResolvedValueOnce({ ...answer(), items: [first] });
		const form = new QuickAddForm();
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(form, photos);
		const stop = ai.watch(() => true);
		photos.add([photo('a.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(ai.status).toBe('filled'));
		return { form, ai, stop };
	}

	it('says it is checking against the barcode, and "Not this product" takes back what it filled', async () => {
		const { form, ai, stop } = await readFirst({ name: 'Kettle', quantity: 1 });
		let answerLookupRun!: (v: unknown) => void;
		mocks.detect.mockImplementationOnce(() => new Promise((r) => (answerLookupRun = r)));
		form.applyLookup(hit);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(2));
		expect(ai.statusText).toBe('Checking the photo against the barcode…');
		answerLookupRun({ ...answer(), items: [full] });
		await vi.waitFor(() => expect(ai.status).toBe('filled'));
		expect(form.field('serial').value).toBe('SN9');
		form.type('description', 'mine');
		ai.dropLookupRead();
		expect(form.field('serial').value).toBe('');
		expect(form.field('model').value).toBe('');
		expect(form.field('description').value).toBe('mine');
		expect(form.field('name').value).toBe('Kettle'); // from the first reading
		stop();
	});

	it('"Not this product" stops a lookup run still going', async () => {
		const { form, ai, stop } = await readFirst({ name: 'Kettle', quantity: 1 });
		let signal!: AbortSignal;
		mocks.detect.mockImplementationOnce((_f, o) => {
			signal = o.signal;
			return new Promise(() => {});
		});
		form.applyLookup(hit);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(2));
		ai.dropLookupRead();
		expect(signal.aborted).toBe(true);
		stop();
	});

	it('is skipped when the fields it could check are filled', async () => {
		const { form, stop } = await readFirst(full);
		form.setTags([{ id: 't', name: 'Kitchen' }]);
		form.applyLookup(hit);
		flushSync();
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		stop();
	});
});

describe('QuickAddAi: a lookup that arrives after the photos', () => {
	const hit = {
		code: '4006381333931',
		status: 'hit' as const,
		product: { title: 'Stabilo', brand: null, image_url: null, category: null },
		cached: false,
		looked_up_at: null,
	};

	it('runs the AI once more with the lookup as context, cancelling a run in flight', async () => {
		const form = new QuickAddForm();
		const photos = new QuickAddPhotos();
		const ai = new QuickAddAi(form, photos);
		const stop = ai.watch(() => true);
		photos.add([photo('a.jpg')]);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(1));
		form.setLookup(hit);
		flushSync();
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(2));
		expect(mocks.detect.mock.calls[1][1].extraInstructions).toContain('Stabilo');
		form.setLookup({ ...hit });
		flushSync();
		expect(mocks.detect).toHaveBeenCalledTimes(2);
		stop();
	});

	it('does not run without photos', async () => {
		const form = new QuickAddForm();
		const ai = new QuickAddAi(form, new QuickAddPhotos());
		const stop = ai.watch(() => true);
		form.setLookup(hit);
		flushSync();
		expect(mocks.detect).not.toHaveBeenCalled();
		stop();
	});
});
