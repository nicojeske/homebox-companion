import { describe, expect, it, vi } from 'vitest';
import type { CleanupOverview, Dismissal, ProblemGroup, ProblemRow } from '$lib/api/cleanup';
import { CleanupPage, type CleanupDeps } from './cleanup.svelte';

const row = (
	itemId: string,
	kind: ProblemRow['kind'] = 'not_tagged',
	room: ProblemRow['room'] = { id: 'k', name: 'Kitchen' }
): ProblemRow => ({
	kind,
	itemId,
	name: `Item ${itemId}`,
	imageId: null,
	assetId: '',
	path: ['Kitchen'],
	room,
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

const dupGroup = (...ids: string[]): ProblemGroup => ({
	kind: 'duplicate',
	id: ids[0],
	members: ids.map((itemId) => ({
		itemId,
		name: 'USB-C Kabel',
		imageId: null,
		assetId: '',
		path: ['Garage'],
		room: null,
	})),
	reasons: ['name'],
	places: [],
});

function overviewOf(
	rows: ProblemRow[],
	dismissed = 0,
	groups: ProblemGroup[] = []
): CleanupOverview {
	const counts: Record<string, number> = {
		not_tagged: 0,
		no_photo: 0,
		vague_name: 0,
		catch_all: 0,
		duplicate: groups.filter((g) => g.kind === 'duplicate').length,
		messy_tag: groups.filter((g) => g.kind === 'messy_tag').length,
	};
	for (const r of rows) counts[r.kind]++;
	return {
		counts,
		total: rows.length + groups.length,
		rooms: {},
		dismissed,
		building: false,
	};
}

/** The server's names for what dismissals mention: `Name of x`, Tags (`t1`...) `Tag t1`. */
const namesOf = (list: Dismissal[]): Record<string, string> =>
	Object.fromEntries(
		list
			.flatMap((d) => d.subject)
			.map((id) => [id, /^t\d$/.test(id) ? `Tag ${id}` : `Name of ${id}`])
	);

function setup(initial: ProblemRow[], initialGroups: ProblemGroup[] = []) {
	let rows = [...initial];
	let groups = [...initialGroups];
	let stored: Dismissal[] = [];
	const toasts: { message: string; run: () => Promise<unknown> }[] = [];
	const counts = { adjust: vi.fn(), refresh: vi.fn(async () => undefined) };
	const deps: CleanupDeps = {
		overview: vi.fn(async () => overviewOf(rows, stored.length, groups)),
		groups: vi.fn(async () => groups),
		rows: vi.fn(async (problem) => rows.filter((r) => r.kind === problem)),
		dismissals: {
			list: vi.fn(async () => ({ dismissals: stored, names: namesOf(stored) })),
			add: vi.fn(async (list: Dismissal[]) => {
				stored.push(...list);
				groups = initialGroups.filter(
					(g) => !stored.some((d) => d.kind === 'duplicate' && d.subject[0] === g.id)
				);
				const gone = new Set(list.map((d) => d.subject[0]));
				rows = rows.filter((r) => !gone.has(r.itemId));
			}),
			remove: vi.fn(async (list: Dismissal[]) => {
				stored = stored.filter((s) => !list.some((d) => d.subject[0] === s.subject[0]));
				groups = initialGroups.filter(
					(g) => !stored.some((d) => d.kind === 'duplicate' && d.subject[0] === g.id)
				);
				rows = [...initial.filter((r) => !stored.some((s) => s.subject[0] === r.itemId))];
			}),
		},
		tags: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		locations: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		scopePath: vi.fn(async () => ['Kitchen', 'Shelf A']),
		counts,
		undoToast: (message, undo) => {
			toasts.push({ message, run: undo.run });
		},
	};
	return { page: new CleanupPage(deps), deps, counts, toasts };
}

describe('CleanupPage', () => {
	it('loads the overview and gives each kind its count, a built-later kind none', async () => {
		const { page } = setup([row('a'), row('b'), row('c', 'no_photo')]);
		await page.open({ scope: null });
		expect(page.total).toBe(3);
		expect(page.countOf('notTagged')).toBe(2);
		expect(page.countOf('noPhoto')).toBe(1);
		expect(page.countOf('duplicates')).toBe(0);
	});

	it('asks for the scope and names it as a path', async () => {
		const { page, deps } = setup([row('a')]);
		await page.open({ scope: 'loc1' });
		expect(deps.overview).toHaveBeenCalledWith('loc1');
		expect(page.scopePath).toEqual(['Kitchen', 'Shelf A']);
		await page.open({ scope: null });
		expect(page.scopePath).toBeNull();
	});

	it("loads a walk kind's rows grouped by Room and lists them in display order", async () => {
		const { page } = setup([
			row('a', 'not_tagged', { id: 'z', name: 'Zed' }),
			row('b', 'not_tagged', { id: 'k', name: 'Kitchen' }),
		]);
		await page.open({ scope: null, kind: 'notTagged' });
		expect(page.groups.map((g) => g.name)).toEqual(['Kitchen', 'Zed']);
		expect(page.orderedIds).toEqual(['b', 'a']);
	});

	it('shows Vague names as a plain list', async () => {
		const { page } = setup([row('a', 'vague_name'), row('b', 'vague_name')]);
		await page.open({ scope: null, kind: 'vague' });
		expect(page.groups).toEqual([]);
		expect(page.rows.map((r) => r.itemId)).toEqual(['a', 'b']);
	});

	describe('dismiss', () => {
		it('drops the row, lowers the counts at once and reports the next row to open', async () => {
			const { page, deps, counts } = setup([row('a'), row('b'), row('c')]);
			await page.open({ scope: null, kind: 'notTagged' });
			const next = await page.dismiss(page.rows[0]);
			expect(next).toBe('b');
			expect(deps.dismissals.add).toHaveBeenCalledWith([{ kind: 'not_tagged', subject: ['a'] }]);
			expect(page.orderedIds).toEqual(['b', 'c']);
			expect(page.countOf('notTagged')).toBe(2);
			expect(page.total).toBe(2);
			expect(page.dismissedCount).toBe(1);
			expect(counts.adjust).toHaveBeenCalledWith(-1);
		});

		it('opens the previous row after the last one, none when the list empties', async () => {
			const { page } = setup([row('a'), row('b')]);
			await page.open({ scope: null, kind: 'notTagged' });
			expect(await page.dismiss(page.rows[1])).toBe('a');
			expect(await page.dismiss(page.rows[0])).toBeNull();
		});

		it("says it in the kind's words with an Undo that raises the counts again", async () => {
			const { page, toasts, counts } = setup([row('a'), row('b')]);
			await page.open({ scope: null, kind: 'notTagged' });
			await page.dismiss(page.rows[0]);
			expect(toasts[0].message).toBe("Won't tag this: Item a");
			await toasts[0].run();
			expect(counts.adjust).toHaveBeenLastCalledWith(1);
			expect(page.countOf('notTagged')).toBe(2);
			expect(page.orderedIds).toEqual(['a', 'b']);
		});

		it('puts everything back and throws when the server refuses', async () => {
			const { page, deps, counts } = setup([row('a')]);
			await page.open({ scope: null, kind: 'notTagged' });
			vi.mocked(deps.dismissals.add).mockRejectedValueOnce(new Error('no'));
			await expect(page.dismiss(page.rows[0])).rejects.toThrow('no');
			expect(page.orderedIds).toEqual(['a']);
			expect(page.countOf('notTagged')).toBe(1);
			expect(counts.adjust).toHaveBeenLastCalledWith(1);
		});
	});

	describe('dismissed', () => {
		it('reads the list and the names in one call and folds a group into one row that restores all', async () => {
			const { page, deps } = setup([]);
			const list = [
				{ kind: 'duplicate', subject: ['a', 'b'] },
				{ kind: 'duplicate', subject: ['a', 'c'] },
				{ kind: 'duplicate', subject: ['b', 'c'] },
			];
			vi.mocked(deps.dismissals.list).mockResolvedValueOnce({
				dismissals: list,
				names: namesOf(list),
			});
			await page.loadDismissed();
			expect(deps.dismissals.list).toHaveBeenCalledTimes(1);
			expect(page.dismissedEntries.map((e) => [e.kind?.id, e.name])).toEqual([
				['duplicates', '3 items: Name of a'],
			]);
			await page.restore(page.dismissedEntries[0]);
			expect(deps.dismissals.remove).toHaveBeenCalledWith(list);
		});

		it('lists every dismissal by kind with the item named, and Restore brings one back', async () => {
			const { page, counts } = setup([row('a'), row('b', 'no_photo')]);
			await page.open({ scope: null });
			await page.open({ scope: null, kind: 'notTagged' });
			await page.dismiss(page.rows[0]);
			await page.loadDismissed();
			expect(page.dismissedEntries.map((e) => [e.kind?.id, e.name])).toEqual([
				['notTagged', 'Name of a'],
			]);
			await page.restore(page.dismissedEntries[0]);
			expect(page.dismissedEntries).toEqual([]);
			expect(page.countOf('notTagged')).toBe(1);
			expect(counts.adjust).toHaveBeenLastCalledWith(1);
		});
	});

	it('files Messy locations dismissals under their kind, a pair named by both locations', async () => {
		const { page, deps } = setup([]);
		const list = [
			{ kind: 'messy_location', subject: ['a', 'b'] },
			{ kind: 'empty_location', subject: ['c'] },
		];
		vi.mocked(deps.dismissals.list).mockResolvedValueOnce({
			dismissals: list,
			names: namesOf(list),
		});
		await page.loadDismissed();
		expect(page.dismissedEntries.map((e) => [e.kind?.id, e.name])).toEqual([
			['locations', '2 locations: Name of a'],
			['locations', 'Name of c'],
		]);
	});

	it("ignores a kind's rows that answer after another kind was opened", async () => {
		const { page, deps } = setup([row('a'), row('b', 'no_photo')]);
		let release: (r: ProblemRow[]) => void = () => undefined;
		vi.mocked(deps.rows).mockImplementationOnce(() => new Promise((r) => (release = r)));
		const slow = page.open({ scope: null, kind: 'notTagged' });
		await page.open({ scope: null, kind: 'noPhoto' });
		release([row('a')]);
		await slow;
		expect(page.rows.map((r) => r.itemId)).toEqual(['b']);
	});

	describe('a desk kind of groups (Likely duplicates)', () => {
		const GROUPS = [dupGroup('a', 'b', 'c'), dupGroup('d', 'e')];

		it("loads the kind's groups and counts each group as 1", async () => {
			const { page, deps } = setup([], GROUPS);
			await page.open({ scope: 'loc', kind: 'duplicates' });
			expect(deps.groups).toHaveBeenCalledWith('duplicate', 'loc');
			expect(page.groupRows.map((g) => g.id)).toEqual(['a', 'd']);
			expect(page.countOf('duplicates')).toBe(2);
			expect(page.total).toBe(2);
		});

		it('dismisses a group as all its pairs in one call and names the next group', async () => {
			const { page, deps, counts } = setup([], GROUPS);
			await page.open({ scope: null, kind: 'duplicates' });
			const next = await page.dismissGroup(page.groupRows[0]);
			expect(next).toBe('d');
			expect(deps.dismissals.add).toHaveBeenCalledWith([
				{ kind: 'duplicate', subject: ['a', 'b'] },
				{ kind: 'duplicate', subject: ['a', 'c'] },
				{ kind: 'duplicate', subject: ['b', 'c'] },
			]);
			expect(page.groupRows.map((g) => g.id)).toEqual(['d']);
			expect(page.countOf('duplicates')).toBe(1);
			expect(page.total).toBe(1);
			expect(counts.adjust).toHaveBeenCalledWith(-1);
		});

		it('says Not duplicates with an Undo that restores every pair', async () => {
			const { page, deps, toasts } = setup([], GROUPS);
			await page.open({ scope: null, kind: 'duplicates' });
			await page.dismissGroup(page.groupRows[0]);
			expect(toasts[0].message).toBe('Not duplicates: 3 items: USB-C Kabel');
			await toasts[0].run();
			expect(deps.dismissals.remove).toHaveBeenCalledWith(
				vi.mocked(deps.dismissals.add).mock.calls[0][0]
			);
			expect(page.groupRows.map((g) => g.id)).toEqual(['a', 'd']);
			expect(page.countOf('duplicates')).toBe(2);
		});

		it('puts the group back and throws when the server refuses', async () => {
			const { page, deps } = setup([], GROUPS);
			await page.open({ scope: null, kind: 'duplicates' });
			vi.mocked(deps.dismissals.add).mockRejectedValueOnce(new Error('no'));
			await expect(page.dismissGroup(page.groupRows[0])).rejects.toThrow('no');
			expect(page.groupRows.map((g) => g.id)).toEqual(['a', 'd']);
			expect(page.countOf('duplicates')).toBe(2);
		});
	});

	describe('Messy tags', () => {
		const tagGroups = (): ProblemGroup[] => [
			{
				kind: 'messy_tag',
				id: 't1',
				members: [],
				tags: [
					{ tagId: 't1', name: 'Cabels', itemCount: 3 },
					{ tagId: 't2', name: 'Cables', itemCount: 1 },
				],
				reasons: ['name'],
				places: [],
			},
			{
				kind: 'messy_tag',
				id: 't4',
				members: [],
				tags: [{ tagId: 't4', name: 'Orphan', itemCount: 0 }],
				reasons: ['unused'],
				places: [],
			},
		];

		it('loads sets and unused Tags as groups and counts each as 1', async () => {
			const { page, deps } = setup([], tagGroups());
			await page.open({ scope: null, kind: 'tags' });
			expect(deps.groups).toHaveBeenCalledWith('messy_tag', null);
			expect(page.groupRows.map((g) => g.id)).toEqual(['t1', 't4']);
			expect(page.countOf('tags')).toBe(2);
		});

		it('says Leave it for an unused Tag with an Undo', async () => {
			const { page, deps, toasts } = setup([], tagGroups());
			await page.open({ scope: null, kind: 'tags' });
			await page.dismissGroup(page.groupRows[1]);
			expect(deps.dismissals.add).toHaveBeenCalledWith([{ kind: 'unused_tag', subject: ['t4'] }]);
			expect(toasts[0].message).toBe('Leave it: Unused tag: Orphan');
		});

		it('renames a Tag, then reads the list again; a refusal throws', async () => {
			const { page, deps } = setup([], tagGroups());
			await page.open({ scope: null, kind: 'tags' });
			await page.renameTag('t1', 'Cables 2');
			expect(deps.tags.rename).toHaveBeenCalledWith('t1', 'Cables 2');
			expect(deps.groups).toHaveBeenCalledTimes(2);
			vi.mocked(deps.tags.rename).mockRejectedValueOnce(new Error('There is already a Tag'));
			await expect(page.renameTag('t1', 'Cables')).rejects.toThrow('already');
		});

		it('deletes a Tag in use, and an unused one only if still unused', async () => {
			const { page, deps } = setup([], tagGroups());
			await page.open({ scope: null, kind: 'tags' });
			await page.deleteTag('t1');
			expect(deps.tags.remove).toHaveBeenLastCalledWith('t1', { onlyIfUnused: false });
			await page.deleteTag('t4', { onlyIfUnused: true });
			expect(deps.tags.remove).toHaveBeenLastCalledWith('t4', { onlyIfUnused: true });
		});

		it('renames and deletes a location, then reads the list again; a refusal throws', async () => {
			const { page, deps } = setup([], tagGroups());
			await page.open({ scope: null, kind: 'tags' });
			await page.renameLocation('l1', 'Larder');
			expect(deps.locations.rename).toHaveBeenCalledWith('l1', 'Larder');
			expect(deps.groups).toHaveBeenCalledTimes(2);
			await page.deleteLocation('l1');
			expect(deps.locations.remove).toHaveBeenCalledWith('l1');
			expect(deps.groups).toHaveBeenCalledTimes(3);
			vi.mocked(deps.locations.remove).mockRejectedValueOnce(new Error('has sub-locations'));
			await expect(page.deleteLocation('l2')).rejects.toThrow('sub-locations');
		});

		it('names dismissed Tag pairs by their Tags', async () => {
			const { page, deps } = setup([], tagGroups());
			const list = [
				{ kind: 'messy_tag', subject: ['t1', 't2'] },
				{ kind: 'unused_tag', subject: ['t4'] },
			];
			vi.mocked(deps.dismissals.list).mockResolvedValueOnce({
				dismissals: list,
				names: namesOf(list),
			});
			await page.loadDismissed();
			expect(page.dismissedEntries.map((e) => [e.kind?.id, e.name])).toEqual([
				['tags', '2 tags: Tag t1'],
				['tags', 'Tag t4'],
			]);
		});
	});
});
