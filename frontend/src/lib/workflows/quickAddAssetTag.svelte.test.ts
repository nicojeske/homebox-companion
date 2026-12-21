import { describe, expect, it, vi } from 'vitest';
import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddForm } from './quickAddForm.svelte';

const holder = (id: string, name: string, isLocation = false): EntityHolder => ({
	id,
	name,
	isLocation,
	archived: false,
	assetId: null,
	thumbnailId: null,
	path: [],
});

function setup(
	options: { holders?: Record<string, EntityHolder[]>; nextTag?: number | null } = {}
) {
	const form = new QuickAddForm();
	const notes: { message: string; undo?: () => void }[] = [];
	const holdersOf = vi.fn(
		async (assetId: string): Promise<AssetHolders> => ({
			assetId,
			holders: options.holders?.[assetId] ?? [],
		})
	);
	const tag = new QuickAddAssetTag(form, {
		holdersOf,
		nextTag: async () => (options.nextTag === undefined ? 2000 : options.nextTag),
		notify: (message, undo) => notes.push({ message, undo }),
	});
	return { form, tag, notes, holdersOf };
}

describe('QuickAddAssetTag: a spare tag', () => {
	it('sets Asset tag with the Scan chip and says nothing when the field was empty', async () => {
		const { form, tag, notes } = setup();
		expect(await tag.enter('001-044')).toBe(true);
		expect(form.field('assetTag')).toMatchObject({ value: '001-044', source: 'scan' });
		expect(tag.notice).toBeNull();
		expect(notes).toEqual([]);
	});

	it('a second spare tag replaces the first with a toast naming old to new, Undo puts it back', async () => {
		const { form, tag, notes } = setup();
		await tag.enter('001-044');
		await tag.enter('001-045');
		expect(form.field('assetTag').value).toBe('001-045');
		expect(notes).toHaveLength(1);
		expect(notes[0].message).toBe('Asset tag: 001-044 → 001-045');
		notes[0].undo?.();
		expect(form.field('assetTag')).toMatchObject({ value: '001-044', source: 'scan' });
	});

	it('the same tag again is a no-op', async () => {
		const { tag, notes } = setup();
		await tag.enter('001-044');
		expect(await tag.enter('001-044')).toBe(true);
		expect(notes).toEqual([]);
	});

	it('takes a tag when the Next tag number is unset (the server decides)', async () => {
		const { form, tag } = setup({ nextTag: null });
		expect(await tag.enter('001-044')).toBe(true);
		expect(form.field('assetTag').value).toBe('001-044');
	});
});

describe('QuickAddAssetTag: refused numbers leave the field unchanged', () => {
	it('999-000 and up', async () => {
		const { form, tag } = setup();
		await tag.enter('001-044');
		expect(await tag.enter('999-000')).toBe(false);
		expect(form.field('assetTag').value).toBe('001-044');
		expect(tag.notice).toEqual({
			kind: 'refused',
			message: '999-000 is an automatic asset ID on nothing',
		});
	});

	it('an automatic number someone holds gets the server wording, no Move tag here', async () => {
		const { tag } = setup({ holders: { '999-005': [holder('i1', 'Saw')] } });
		expect(await tag.enter('999-005')).toBe(false);
		expect(tag.notice?.kind).toBe('refused');
	});

	it('at or above the Next tag number', async () => {
		const { form, tag } = setup({ nextTag: 50 });
		expect(await tag.enter('000-049')).toBe(true);
		expect(await tag.enter('000-050')).toBe(false);
		expect(form.field('assetTag').value).toBe('000-049');
		expect(tag.notice).toEqual({ kind: 'refused', message: 'No tag 000-050 has been printed' });
		expect(await tag.enter('000-051')).toBe(false);
	});

	it('a new accepted entry clears the notice', async () => {
		const { tag } = setup({ nextTag: 50 });
		await tag.enter('000-080');
		expect(tag.notice).not.toBeNull();
		await tag.enter('000-010');
		expect(tag.notice).toBeNull();
	});
});

describe('QuickAddAssetTag: a held tag', () => {
	it('is blocked naming the holder and the field is unchanged', async () => {
		const { form, tag } = setup({ holders: { '001-044': [holder('i1', 'Drill')] } });
		expect(await tag.enter('001-044')).toBe(false);
		expect(form.field('assetTag').value).toBe('');
		expect(tag.notice).toEqual({
			kind: 'held',
			assetId: '001-044',
			holder: expect.objectContaining({ id: 'i1', name: 'Drill', isLocation: false }),
		});
	});

	it('Move tag here sets the field and records the move; nothing else is touched', async () => {
		const { form, tag } = setup({ holders: { '001-044': [holder('i1', 'Drill')] } });
		await tag.enter('001-044');
		tag.moveHere();
		expect(form.field('assetTag')).toMatchObject({ value: '001-044', source: 'scan' });
		expect(form.moveFrom).toEqual({ id: 'i1', name: 'Drill', isLocation: false });
		expect(tag.notice).toBeNull();
	});

	it('typing another number drops a recorded move', async () => {
		const { form, tag } = setup({ holders: { '001-044': [holder('i1', 'Drill')] } });
		await tag.enter('001-044');
		tag.moveHere();
		form.type('assetTag', '001-045');
		expect(form.moveFrom).toBeNull();
	});

	it('an unreachable holder lookup never blocks (the server refuses on save)', async () => {
		const { form } = setup();
		const tag = new QuickAddAssetTag(form, {
			holdersOf: async () => {
				throw new Error('offline');
			},
			nextTag: async () => 2000,
			notify: () => {},
		});
		expect(await tag.enter('001-044')).toBe(true);
	});
});

describe('QuickAddAssetTag: typed numbers (mouse)', () => {
	it('reads the typed text as an asset number', async () => {
		const { form, tag } = setup();
		expect(await tag.typed('a44')).toBe(true);
		expect(form.field('assetTag')).toMatchObject({ value: '000-044', source: 'scan' });
	});

	it('refuses text that is no tag number', async () => {
		const { form, tag } = setup();
		expect(await tag.typed('hello')).toBe(false);
		expect(form.field('assetTag').value).toBe('');
		expect(tag.notice).toEqual({ kind: 'refused', message: 'hello is not an asset tag number' });
	});

	it('a held typed number shows the block', async () => {
		const { tag } = setup({ holders: { '001-044': [holder('i1', 'Drill')] } });
		await tag.typed('001-044');
		expect(tag.notice?.kind).toBe('held');
	});

	it('clearing the field empties it and clears the notice and move', async () => {
		const { form, tag } = setup({ holders: { '001-044': [holder('i1', 'Drill')] } });
		await tag.enter('001-044');
		tag.moveHere();
		await tag.typed('');
		expect(form.field('assetTag').value).toBe('');
		expect(form.moveFrom).toBeNull();
	});
});
