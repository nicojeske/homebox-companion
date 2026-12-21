import { describe, expect, it } from 'vitest';
import type { KeepPlan } from './keepPlan';
import { keepRequest } from './keepRequest';

const plan = (over: Partial<KeepPlan> = {}): KeepPlan => ({
	keptId: 'a',
	deleteIds: ['b', 'c'],
	fills: [{ key: 'manufacturer', label: 'Maker', fromId: 'b', value: 'Anker' }],
	takes: [
		{ key: 'notes', label: 'Notes', fromId: 'c', value: 'from the market' },
		{ key: 'location', label: 'Location', fromId: 'c', value: 'Shelf', raw: 'loc2' },
	],
	addTags: [{ id: 't2', name: 'Cables' }],
	attachments: [{ fromId: 'b', attachmentId: 'b1', title: 'front.jpg' }],
	assetId: { status: 'one', assetId: '000-044', fromId: 'b', spare: ['000-010'] },
	dropped: [],
	...over,
});

describe('keepRequest', () => {
	it('sends the plan as the keep call takes it', () => {
		expect(keepRequest(plan())).toEqual({
			keptId: 'a',
			deleteIds: ['b', 'c'],
			fills: [{ key: 'manufacturer', value: 'Anker' }],
			takes: [
				{ key: 'notes', value: 'from the market' },
				{ key: 'location', value: 'Shelf', raw: 'loc2' },
			],
			addTagIds: ['t2'],
			attachments: [{ fromId: 'b', attachmentId: 'b1' }],
			assetId: '000-044',
			done: [],
			copied: [],
		});
	});

	it('leaves the asset ID alone when nobody is Tagged', () => {
		expect(keepRequest(plan({ assetId: { status: 'none', spare: [] } })).assetId).toBeNull();
	});

	it('refuses to be built while the asset ID is still to be chosen', () => {
		const choose = plan({
			assetId: { status: 'choose', options: [], spare: [] },
		});
		expect(() => keepRequest(choose)).toThrow();
	});

	it('carries what a Retry should not repeat', () => {
		const request = keepRequest(plan(), { done: ['attachments'], copied: ['b1'] });
		expect(request.done).toEqual(['attachments']);
		expect(request.copied).toEqual(['b1']);
	});
});
