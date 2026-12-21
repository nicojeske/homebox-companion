import { describe, expect, it } from 'vitest';
import type { KeepPlan } from './keepPlan';
import { keepSummary } from './keepSummary';

const empty: KeepPlan = {
	keptId: 'a',
	deleteIds: ['b', 'c'],
	fills: [],
	takes: [],
	addTags: [],
	attachments: [],
	assetId: { status: 'none', spare: [] },
	dropped: [],
};
const names = { a: 'A', b: 'B', c: 'C' };

describe('keepSummary', () => {
	it('says only what is kept and deleted when nothing moves', () => {
		expect(keepSummary(empty, names)).toEqual({
			keep: 'Keep A.',
			lines: [],
			remove: 'Then delete B and C.',
		});
	});

	it('lists fills by the item they come from, takes, attachments, tags and dropped values', () => {
		const plan: KeepPlan = {
			...empty,
			fills: [
				{ key: 'manufacturer', label: 'Manufacturer', fromId: 'b', value: 'x' },
				{ key: 'modelNumber', label: 'Model', fromId: 'b', value: 'y' },
				{ key: 'serialNumber', label: 'Serial', fromId: 'c', value: 'z' },
			],
			takes: [{ key: 'notes', label: 'Notes', fromId: 'c', value: 'sea' }],
			attachments: [1, 2, 3, 4].map((n) => ({ fromId: 'b', attachmentId: `x${n}`, title: '' })),
			addTags: [{ id: 't', name: 'Cables' }],
			dropped: [{ key: 'notes', label: 'Notes', fromId: 'b', value: 'bees' }],
		};
		expect(keepSummary(plan, names).lines).toEqual([
			'Fill Manufacturer, Model from B.',
			'Fill Serial from C.',
			'Take Notes from C.',
			'Add 4 attachments.',
			'Tags: add Cables.',
			'Dropped: B’s Notes “bees”.',
		]);
	});

	it('lists the value of the kept item that a take replaces under Dropped', () => {
		const plan: KeepPlan = {
			...empty,
			takes: [{ key: 'notes', label: 'Notes', fromId: 'c', value: 'note 2' }],
			dropped: [{ key: 'notes', label: 'Notes', fromId: 'a', value: 'kept note' }],
		};
		expect(keepSummary(plan, names).lines).toEqual([
			'Take Notes from C.',
			'Dropped: A’s Notes “kept note”.',
		]);
	});

	it('uses the singular, and says which number stays and which become spare', () => {
		const plan: KeepPlan = {
			...empty,
			attachments: [{ fromId: 'b', attachmentId: 'x', title: '' }],
			addTags: [
				{ id: 't', name: 'Cables' },
				{ id: 'u', name: 'Tech' },
			],
			assetId: { status: 'one', assetId: '000-090', fromId: 'b', spare: ['000-085'] },
		};
		expect(keepSummary(plan, names).lines).toEqual([
			'Add 1 attachment.',
			'Tags: add Cables, Tech.',
			'Asset ID 000-090 stays (from B). 000-085 becomes a spare asset tag.',
		]);
	});

	it('shortens a long dropped value', () => {
		const value = 'word '.repeat(40).trim();
		const [line] = keepSummary(
			{ ...empty, dropped: [{ key: 'notes', label: 'Notes', fromId: 'b', value }] },
			names
		).lines;
		expect(line.length).toBeLessThan(80);
		expect(line).toContain('…');
	});
});
