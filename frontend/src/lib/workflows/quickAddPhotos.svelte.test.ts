import { describe, expect, it } from 'vitest';
import { QuickAddPhotos } from './quickAddPhotos.svelte';

const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('QuickAddPhotos', () => {
	it('keeps photos in the order added, the first one primary', () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg')]);
		expect(photos.items.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg']);
		expect(photos.primary?.file.name).toBe('a.jpg');
	});

	it('skips files that are not images and says how many', () => {
		const photos = new QuickAddPhotos();
		const skipped = photos.add([
			file('a.jpg'),
			new File(['x'], 'n.pdf', { type: 'application/pdf' }),
		]);
		expect(skipped).toBe(1);
		expect(photos.items).toHaveLength(1);
	});

	it('makes a tapped photo primary by moving it to the front', () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg'), file('c.jpg')]);
		photos.makePrimary(photos.items[2].id);
		expect(photos.items.map((p) => p.file.name)).toEqual(['c.jpg', 'a.jpg', 'b.jpg']);
	});

	it('removes a photo, and the next one becomes primary', () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg')]);
		photos.remove(photos.items[0].id);
		expect(photos.primary?.file.name).toBe('b.jpg');
	});

	it('uploads primary first, in order, and drops the ones that went up', async () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg'), file('c.jpg')]);
		photos.makePrimary(photos.items[1].id);
		const sent: string[] = [];
		const failed = await photos.uploadTo(async (f) => {
			sent.push(f.name);
		});
		expect(sent).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);
		expect(failed).toBe(0);
		expect(photos.items).toEqual([]);
	});

	it('keeps the failed ones, marked, and retries only those', async () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg'), file('c.jpg')]);
		expect(
			await photos.uploadTo(async (f) => {
				if (f.name === 'b.jpg') throw new Error('boom');
			})
		).toBe(1);
		expect(photos.items.map((p) => [p.file.name, p.failed])).toEqual([['b.jpg', true]]);
		const sent: string[] = [];
		expect(await photos.uploadTo(async (f) => void sent.push(f.name))).toBe(0);
		expect(sent).toEqual(['b.jpg']);
		expect(photos.items).toEqual([]);
	});

	it('clear discards everything', () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg')]);
		photos.clear();
		expect(photos.items).toEqual([]);
	});
});

describe('QuickAddPhotos: draft snapshot', () => {
	it('restores the files in order, primary first, into a fresh list', () => {
		const a = new QuickAddPhotos();
		const one = new File(['1'], 'one.jpg', { type: 'image/jpeg' });
		const two = new File(['2'], 'two.jpg', { type: 'image/jpeg' });
		a.add([one, two]);
		const b = new QuickAddPhotos();
		b.restore(a.snapshot());
		expect(b.items.map((p) => p.file)).toEqual([one, two]);
		expect(b.primary?.file).toBe(one);
		b.add([new File(['3'], 'three.jpg', { type: 'image/jpeg' })]);
		expect(new Set(b.items.map((p) => p.id)).size).toBe(3);
	});

	it('an upload that ends after the next item started leaves its photos alone', async () => {
		const photos = new QuickAddPhotos();
		photos.add([file('a.jpg'), file('b.jpg')]);
		let done: () => void = () => {};
		const sent: string[] = [];
		const run = photos.uploadTo((f) => {
			sent.push(f.name);
			return f.name === 'a.jpg' ? new Promise<void>((resolve) => (done = resolve)) : boom();
		});
		photos.clear();
		photos.add([file('next.jpg')]);
		done();
		// Its own failure counts, not what the next item holds.
		expect(await run).toBe(1);
		expect(sent).toEqual(['a.jpg', 'b.jpg']);
		expect(photos.items).toMatchObject([{ failed: false }]);
		expect(photos.primaryPending).toBe(true);
	});
});

const boom = () => Promise.reject(new Error('boom'));
