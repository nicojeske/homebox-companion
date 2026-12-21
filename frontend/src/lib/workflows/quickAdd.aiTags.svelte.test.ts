import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ detect: vi.fn(), fetchTags: vi.fn(), tags: [] as unknown[] }));
vi.mock('$lib/api/vision', () => ({ vision: { detect: mocks.detect } }));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: {
		get tags() {
			return mocks.tags;
		},
		fetchTags: mocks.fetchTags,
	},
}));

import { QuickAdd } from './quickAdd.svelte';

const TAGS = [
	{ id: 't1', name: 'Pens' },
	{ id: 't2', name: 'Office' },
];
const answer = (over: Record<string, unknown> = {}) => ({
	items: [
		{
			name: 'Stabilo',
			quantity: 1,
			tag_ids: ['t1'],
			suggested_tags: ['Fineliner', 'pens'],
			...over,
		},
	],
	message: '',
	compressed_images: [],
});

async function run(add: QuickAdd) {
	add.photos.add([new File(['x'], 'a.jpg', { type: 'image/jpeg' })]);
	await add.ai.refresh();
}

beforeEach(() => {
	mocks.detect.mockReset().mockResolvedValue(answer());
	mocks.tags = TAGS;
	mocks.fetchTags.mockReset().mockImplementation(async () => mocks.tags);
});

describe('QuickAdd: the AI answer and Tags (#116)', () => {
	it('with empty Tags fills the matching Tag as an AI chip and offers the new name', async () => {
		const add = new QuickAdd();
		await run(add);
		await vi.waitFor(() => expect(add.form.tags).toEqual([{ id: 't1', name: 'Pens' }]));
		expect(add.form.isAiTag('t1')).toBe(true);
		expect(add.form.tagOffers).toEqual(['Fineliner']);
	});

	it('with Tags already set, every AI Tag is only an offer', async () => {
		const add = new QuickAdd();
		add.form.setTags([{ id: 't2', name: 'Office' }]);
		await run(add);
		await vi.waitFor(() => expect(add.form.tagOffers).toEqual(['Pens', 'Fineliner']));
		expect(add.form.tags).toEqual([{ id: 't2', name: 'Office' }]);
	});
});
