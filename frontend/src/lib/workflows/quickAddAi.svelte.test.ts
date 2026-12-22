import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';
import { NetworkError } from '$lib/api/client';

const mocks = vi.hoisted(() => ({ detect: vi.fn(), correct: vi.fn() }));
vi.mock('$lib/api/vision', () => ({ vision: { detect: mocks.detect, correct: mocks.correct } }));

import { QuickAddAi } from './quickAddAi.svelte';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const answer = (over: Record<string, unknown> = {}) => ({
	items: [
		{
			name: 'Stabilo Point 88',
			quantity: 1,
			description: 'Fineliner',
			manufacturer: 'Stabilo',
			model_number: '88/57',
			serial_number: null,
			purchase_price: 1.5,
			notes: null,
			tag_ids: ['t1'],
			suggested_tags: ['Pens'],
			...over,
		},
	],
	message: '',
	compressed_images: [],
});
const hit = (): BarcodeLookup => ({
	code: '4006381333931',
	status: 'hit',
	product: {
		title: 'Stabilo Point 88',
		brand: 'STABILO',
		image_url: null,
		category: 'Office > Pens',
		model: '88/57',
	},
	cached: false,
	looked_up_at: '2026-12-21T10:00:00Z',
});

function setup() {
	const form = new QuickAddForm();
	const photos = new QuickAddPhotos();
	const onAnswer = vi.fn();
	return { form, photos, onAnswer, ai: new QuickAddAi(form, photos, { onAnswer }) };
}

beforeEach(() => mocks.detect.mockReset().mockResolvedValue(answer()));

describe('QuickAddAi: one run over the photos', () => {
	it('makes no call without photos', async () => {
		const { ai } = setup();
		await ai.refresh();
		expect(mocks.detect).not.toHaveBeenCalled();
		expect(ai.statusText).toBeNull();
	});

	it('sends every photo on the Quick-add path, says what it is looking at, then fills empty fields with the AI chip', async () => {
		const { ai, form, photos } = setup();
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		const run = ai.refresh();
		expect(ai.statusText).toBe('Looking at 2 photos…');
		await run;
		const [first, options] = mocks.detect.mock.calls[0];
		expect(first.name).toBe('a.jpg');
		expect(options.additionalImages.map((f: File) => f.name)).toEqual(['b.jpg']);
		expect(options).toMatchObject({ quickAdd: true });
		expect(form.field('name')).toMatchObject({ value: 'Stabilo Point 88', source: 'ai' });
		expect(form.field('description')).toMatchObject({ value: 'Fineliner', source: 'ai' });
		expect(form.field('manufacturer').value).toBe('Stabilo');
		expect(form.field('model').value).toBe('88/57');
		expect(form.field('price').value).toBe('1.5');
		expect(ai.statusText).toBe('Filled empty fields · another photo refines it');
	});

	it('says "1 photo" for one photo', () => {
		const { ai, photos } = setup();
		photos.add([photo('a.jpg')]);
		void ai.refresh();
		expect(ai.statusText).toBe('Looking at 1 photo…');
	});

	it('keeps typed values and shows a differing AI value as a pill', async () => {
		const { ai, form, photos } = setup();
		form.type('name', 'My pen');
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		expect(form.field('name')).toMatchObject({
			value: 'My pen',
			pills: [{ source: 'ai', value: 'Stabilo Point 88' }],
		});
	});

	it('a second answer fills the still empty fields; differing values for filled ones, the AI own included, only become pills', async () => {
		const { ai, form, photos } = setup();
		mocks.detect.mockResolvedValueOnce(answer({ manufacturer: null, notes: null }));
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		mocks.detect.mockResolvedValueOnce(
			answer({ name: 'Stabilo Point 88 fineliner', manufacturer: 'Stabilo', notes: 'Blue' })
		);
		photos.add([photo('b.jpg')]);
		await ai.refresh();
		expect(form.field('name')).toMatchObject({
			value: 'Stabilo Point 88',
			pills: [{ source: 'ai', value: 'Stabilo Point 88 fineliner' }],
		});
		expect(form.field('manufacturer')).toMatchObject({ value: 'Stabilo', source: 'ai' });
		expect(form.field('notes')).toMatchObject({ value: 'Blue', source: 'ai' });
	});

	it('removing a photo runs again over the rest; removing the last one makes no call and clears the status', async () => {
		const { ai, photos } = setup();
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		await ai.refresh();
		photos.remove(photos.items[1].id);
		await ai.refresh();
		expect(mocks.detect).toHaveBeenCalledTimes(2);
		expect(mocks.detect.mock.calls[1][1].additionalImages).toEqual([]);
		photos.remove(photos.items[0].id);
		await ai.refresh();
		expect(mocks.detect).toHaveBeenCalledTimes(2);
		expect(ai.statusText).toBeNull();
	});

	it('cancels the run still going when the next one starts, and ignores its answer', async () => {
		const { ai, form, photos } = setup();
		let first!: AbortSignal;
		let release!: (v: unknown) => void;
		mocks.detect.mockImplementationOnce((_f, o) => {
			first = o.signal;
			return new Promise((r) => (release = r));
		});
		photos.add([photo('a.jpg')]);
		const slow = ai.refresh();
		photos.add([photo('b.jpg')]);
		await ai.refresh();
		expect(first.aborted).toBe(true);
		release(answer({ name: 'Stale' }));
		await slow;
		expect(form.field('name').value).toBe('Stabilo Point 88');
		expect(ai.statusText).toBe('Filled empty fields · another photo refines it');
	});

	it('removing the last photo cancels a run in progress', async () => {
		const { ai, photos } = setup();
		let signal!: AbortSignal;
		mocks.detect.mockImplementationOnce((_f, o) => {
			signal = o.signal;
			return new Promise(() => {});
		});
		photos.add([photo('a.jpg')]);
		void ai.refresh();
		photos.remove(photos.items[0].id);
		await ai.refresh();
		expect(signal.aborted).toBe(true);
		expect(ai.statusText).toBeNull();
	});
});

describe('QuickAddAi: the lookup as context', () => {
	it('sends the found product as extra instructions', async () => {
		const { ai, form, photos } = setup();
		form.setLookup(hit());
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		const text: string = mocks.detect.mock.calls[0][1].extraInstructions;
		for (const part of ['Stabilo Point 88', 'STABILO', '88/57', 'Office > Pens']) {
			expect(text).toContain(part);
		}
		expect(text).toMatch(/confirm|correct/i);
	});

	it('sends no extra instructions for a miss or without a lookup', async () => {
		const { ai, form, photos } = setup();
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		form.setLookup({ ...hit(), status: 'miss', product: null });
		await ai.refresh();
		expect(mocks.detect.mock.calls.map((c) => c[1].extraInstructions)).toEqual([
			undefined,
			undefined,
		]);
	});
});

describe('QuickAddAi: when it cannot answer', () => {
	it.each([
		['a provider error', new Error('500')],
		['a timeout', new NetworkError('timed out', new Error('abort'), { isTimeout: true })],
	])('says AI unavailable after %s and leaves the form alone', async (_n, error) => {
		const { ai, form, photos } = setup();
		mocks.detect.mockRejectedValueOnce(error);
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		expect(ai.statusText).toBe('AI unavailable · type the rest');
		expect(form.field('name').value).toBe('');
	});

	it('says so when the AI finds nothing in the photos', async () => {
		const { ai, photos } = setup();
		mocks.detect.mockResolvedValueOnce({ items: [], message: '', compressed_images: [] });
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		expect(ai.statusText).toBe("Couldn't tell what this is · another photo may help");
	});

	it('the next photo tries again after a failure', async () => {
		const { ai, form, photos } = setup();
		mocks.detect.mockRejectedValueOnce(new Error('500'));
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		photos.add([photo('b.jpg')]);
		await ai.refresh();
		expect(form.field('name').value).toBe('Stabilo Point 88');
	});
});

describe('QuickAddAi: the answer hook for AI Tags', () => {
	it('hands the whole answer to onAnswer', async () => {
		const { ai, photos, onAnswer } = setup();
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		expect(onAnswer).toHaveBeenCalledWith(
			expect.objectContaining({ tag_ids: ['t1'], suggested_tags: ['Pens'] })
		);
	});
});

describe('QuickAddAi: the note (Tell the AI)', () => {
	beforeEach(() => mocks.correct.mockReset());

	it('sends the note with every photo run, after the lookup, and says so', async () => {
		const { ai, form, photos } = setup();
		form.setLookup(hit());
		form.aiNote = 'a spare part for the dishwasher';
		photos.add([photo('a.jpg')]);
		const run = ai.refresh();
		expect(ai.statusText).toBe('Looking at 1 photo with your note…');
		await run;
		const text: string = mocks.detect.mock.calls[0][1].extraInstructions;
		expect(text.indexOf('barcode lookup')).toBeLessThan(text.indexOf('dishwasher'));
		expect(ai.statusText).toBe('Filled empty fields · with your note');
	});

	it('sends no note when the box is blank', async () => {
		const { ai, form, photos } = setup();
		form.aiNote = '   ';
		photos.add([photo('a.jpg')]);
		await ai.refresh();
		expect(mocks.detect.mock.calls[0][1].extraInstructions).toBeUndefined();
		expect(ai.statusText).toBe('Filled empty fields · another photo refines it');
	});

	it('tell: needs a photo and a note', async () => {
		const { ai, form, photos } = setup();
		form.aiNote = 'x';
		expect(await ai.tell()).toBe('failed');
		form.aiNote = '';
		photos.add([photo('a.jpg')]);
		expect(await ai.tell()).toBe('failed');
		expect(mocks.correct).not.toHaveBeenCalled();
	});

	it('tell without a split handler asks for one item and uses the first answer', async () => {
		mocks.correct.mockResolvedValue({
			items: [{ name: 'Socket set', quantity: 2 }, { name: 'Other' }],
			message: '',
		});
		const { ai, form, photos, onAnswer } = setup();
		photos.add([photo('a.jpg'), photo('b.jpg')]);
		form.fill('name', 'Socket', 'ai');
		form.aiNote = 'two sockets';
		expect(await ai.tell()).toBe('applied');
		const [files, current, note, options] = mocks.correct.mock.calls[0];
		expect(files.map((f: File) => f.name)).toEqual(['a.jpg', 'b.jpg']);
		expect(current).toMatchObject({ name: 'Socket', quantity: 1 });
		expect(note).toBe('two sockets');
		expect(options.singleItem).toBe(true);
		expect(form.field('name')).toMatchObject({ value: 'Socket set', source: 'ai' });
		expect(form.field('quantity').value).toBe('2');
		expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Socket set' }));
		expect(ai.statusText).toBe('Updated from your note · another photo refines it');
		expect(form.aiNote).toBe('two sockets');
	});

	it('tell hands several items to the split handler', async () => {
		mocks.correct.mockResolvedValue({ items: [{ name: 'A' }, { name: 'B' }], message: '' });
		const { ai, form, photos } = setup();
		photos.add([photo('a.jpg')]);
		form.aiNote = 'two cables';
		const several = vi.fn(async () => {});
		expect(await ai.tell({ several })).toBe('split');
		expect(mocks.correct.mock.calls[0][3].singleItem).toBe(false);
		expect(several).toHaveBeenCalledWith([{ name: 'A' }, { name: 'B' }]);
	});

	it('a photo run started meanwhile cancels tell, which then changes nothing', async () => {
		let release: (v: unknown) => void = () => {};
		mocks.correct.mockReturnValue(new Promise((resolve) => (release = resolve)));
		const { ai, form, photos } = setup();
		photos.add([photo('a.jpg')]);
		form.aiNote = 'x';
		const telling = ai.tell();
		expect(ai.telling).toBe(true);
		await vi.waitFor(() => expect(mocks.correct).toHaveBeenCalled());
		const run = ai.refresh();
		release({ items: [{ name: 'Late' }], message: '' });
		expect(await telling).toBe('cancelled');
		await run;
		expect(ai.telling).toBe(false);
		expect(form.field('name').value).toBe('Stabilo Point 88');
	});
});
