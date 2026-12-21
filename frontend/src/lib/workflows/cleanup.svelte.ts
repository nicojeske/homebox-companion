/**
 * The Cleanup page's state (spec #45, Cleanup): the counts Home and the kinds pane show, the
 * open kind's rows, the scope, Dismiss with its Undo and the dismissed list with Restore. Pages
 * and the layout are views of it (`routes/cleanup/+layout.svelte` owns one for the whole
 * `/cleanup/...` subtree, so Back and links keep it). It is also where later kinds plug in:
 * a kind's list loads in `#loadRows`, its counts come from `overview.counts`, its Dismissal
 * shape is in `server/services/dismissals.py`.
 */
import {
	cleanup,
	type CleanupOverview,
	type Dismissal,
	type GroupKind,
	type ProblemGroup,
	type ProblemRow,
} from '$lib/api/cleanup';
import { entities } from '$lib/api/entities';
import { tags as tagsApi } from '$lib/api/tags';
import type { ItemProblem } from '$lib/api/items';
import { locations } from '$lib/api/locations';
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { groupDismissals, groupTitle } from '$lib/cleanup/groups';
import {
	CLEANUP_KINDS,
	countKey,
	kindById,
	kindOfProblem,
	type CleanupKind,
	type CleanupKindId,
} from '$lib/cleanup/kinds';
import { groupByRoom, type RoomGroup } from '$lib/cleanup/rooms';
import { refreshAfterTagWrite } from '$lib/services/tagWrite';
import { undoableToast } from '$lib/services/undoableToast';

export interface CleanupDeps {
	overview(scope: string | null): Promise<CleanupOverview>;
	rows(problem: ItemProblem, scope: string | null): Promise<ProblemRow[]>;
	/** A desk kind's open groups. */
	groups(kind: GroupKind, scope: string | null): Promise<ProblemGroup[]>;
	dismissals: {
		list(): Promise<Dismissal[]>;
		add(list: Dismissal[]): Promise<unknown>;
		remove(list: Dismissal[]): Promise<unknown>;
	};
	/** The name of a dismissed item (null when it is gone). */
	holderName(id: string): Promise<string | null>;
	/** The name of a Tag (null when it is gone). */
	tagName(id: string): Promise<string | null>;
	/** Tag writes (the page reads the list again after each). */
	tags: {
		rename(id: string, name: string): Promise<unknown>;
		remove(id: string, opts: { onlyIfUnused: boolean }): Promise<unknown>;
	};
	/** The names from the top-level Room down to the scope location, null when unknown. */
	scopePath(id: string): Promise<string[] | null>;
	counts: { adjust(delta: number): void; refresh(): Promise<void> };
	undoToast(message: string, undo: { run: () => Promise<unknown>; undone: string }): unknown;
}

/** One line of "Show n dismissed". */
export interface DismissedEntry {
	dismissal: Dismissal;
	/** The kind it belongs to; undefined for one this version does not know. */
	kind: CleanupKind | undefined;
	/** What it is about: the item's name. */
	name: string;
}

/** Dismissal kinds whose subject is a pair (named by both). */
const PAIR_KINDS = new Set(['duplicate', 'messy_location']);
/** The kind a dismissal of Messy tags belongs to, by the server's name of it. */
const TAG_DISMISSALS = new Set(['messy_tag', 'unused_tag']);

const PROBLEM_OF_KIND: Record<string, ItemProblem | undefined> = {
	not_tagged: 'not_tagged',
	no_photo: 'no_photo',
	vague_name: 'vague_name',
	catch_all: 'catch_all',
};

export class CleanupPage {
	scope = $state<string | null>(null);
	scopePath = $state<string[] | null>(null);
	overview = $state<CleanupOverview | null>(null);
	kindId = $state<CleanupKindId | null>(null);
	rows = $state<ProblemRow[]>([]);
	/** The open desk kind's groups (a kind with `groups`), else empty. */
	groupRows = $state<ProblemGroup[]>([]);
	rowsStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	dismissedEntries = $state<DismissedEntry[]>([]);
	dismissedLoaded = $state(false);

	/** Bumped by each load so an answer that comes late is dropped. */
	#generation = 0;

	constructor(private deps: CleanupDeps) {}

	get kind(): CleanupKind | undefined {
		return kindById(this.kindId ?? undefined);
	}
	/** Open problems (scoped by the scope chip), 0 until the first answer. */
	get total(): number {
		return this.overview?.total ?? 0;
	}
	get dismissedCount(): number {
		return this.overview?.dismissed ?? 0;
	}
	/** The open kind's rows grouped by Room (walk kinds); empty for a plain list (Vague names). */
	get groups(): RoomGroup[] {
		return this.kind?.group === 'walk' ? groupByRoom(this.rows) : [];
	}
	/** The open kind's rows in the order the list shows them: what Up / Down and "next" walk. */
	get orderedRows(): ProblemRow[] {
		return this.kind?.group === 'walk' ? this.groups.flatMap((g) => g.rows) : this.rows;
	}
	get orderedIds(): string[] {
		return this.orderedRows.map((r) => r.itemId);
	}

	countOf(id: CleanupKindId): number {
		const kind = kindById(id);
		const key = kind && countKey(kind);
		return key ? (this.overview?.counts[key] ?? 0) : 0;
	}

	/** Follow the URL: the scope, the open kind (none on Home) and their numbers. */
	async open({ scope, kind }: { scope: string | null; kind?: CleanupKindId }): Promise<void> {
		const mine = ++this.#generation;
		const scopeChanged = scope !== this.scope;
		this.scope = scope;
		this.kindId = kind ?? null;
		if (scopeChanged) {
			this.rows = [];
			this.groupRows = [];
		}
		if (!scope) this.scopePath = null;
		await Promise.all([
			this.#loadOverview(mine),
			this.#loadRows(mine),
			scope && scopeChanged
				? this.deps.scopePath(scope).then(
						(path) => mine === this.#generation && (this.scopePath = path),
						() => undefined
					)
				: undefined,
		]);
	}

	/** Read the numbers and the open list again (after a write elsewhere). */
	async reload(): Promise<void> {
		const mine = ++this.#generation;
		await Promise.all([this.#loadOverview(mine), this.#loadRows(mine)]);
	}

	async #loadOverview(mine: number): Promise<void> {
		try {
			const overview = await this.deps.overview(this.scope);
			if (mine === this.#generation) this.overview = overview;
		} catch {
			// The page keeps the last numbers; the next change reads them again.
		}
	}

	async #loadRows(mine: number): Promise<void> {
		const { problem, groups } = this.kind ?? {};
		if (!problem && !groups) {
			this.rows = [];
			this.groupRows = [];
			this.rowsStatus = 'idle';
			return;
		}
		if (this.rows.length === 0 && this.groupRows.length === 0) this.rowsStatus = 'loading';
		try {
			// A desk kind of groups loads its own list; a later group kind adds nothing here.
			if (groups) {
				const found = await this.deps.groups(groups, this.scope);
				if (mine !== this.#generation) return;
				this.groupRows = found;
			} else if (problem) {
				const rows = await this.deps.rows(problem, this.scope);
				if (mine !== this.#generation) return;
				this.rows = rows;
			}
			this.rowsStatus = 'ready';
		} catch {
			if (mine === this.#generation) this.rowsStatus = 'error';
		}
	}

	/**
	 * Dismiss the row with its kind's label. The row leaves the list and the counts drop at once;
	 * the toast's Undo raises them. Returns the row to open next (the one after it, else the one
	 * before, else none), or throws, with everything put back, when the server refuses.
	 */
	async dismiss(row: ProblemRow): Promise<string | null> {
		const kind = kindOfProblem(row.kind);
		const ordered = this.orderedIds;
		const at = ordered.indexOf(row.itemId);
		const next = ordered[at + 1] ?? ordered[at - 1] ?? null;
		const entry: Dismissal = { kind: row.kind, subject: [row.itemId] };

		this.#applyDismissed(row, -1);
		try {
			await this.deps.dismissals.add([entry]);
		} catch (err) {
			this.#applyDismissed(row, +1, at);
			throw err;
		}
		void this.deps.counts.refresh();
		this.deps.undoToast(`${kind.dismissLabel}: ${row.name}`, {
			run: async () => {
				await this.deps.dismissals.remove([entry]);
				this.deps.counts.adjust(+1);
				await this.reload();
				void this.deps.counts.refresh();
			},
			undone: `Back on the list: ${row.name}`,
		});
		return next === row.itemId ? null : next;
	}

	/**
	 * Dismiss a whole group (every pair of it, one call) with its kind's label. Like `dismiss`:
	 * the group leaves the list and the counts drop at once, the toast's Undo restores every pair;
	 * returns the group to open next, or throws with everything put back.
	 */
	async dismissGroup(group: ProblemGroup): Promise<string | null> {
		const kind = this.kind ?? CLEANUP_KINDS.find((k) => k.groups === group.kind);
		const ids = this.groupRows.map((g) => g.id);
		const at = ids.indexOf(group.id);
		const next = ids[at + 1] ?? ids[at - 1] ?? null;
		const entries = groupDismissals(group);

		this.#applyGroupDismissed(group, -1);
		try {
			await this.deps.dismissals.add(entries);
		} catch (err) {
			this.#applyGroupDismissed(group, +1, at);
			throw err;
		}
		void this.deps.counts.refresh();
		this.deps.undoToast(`${kind?.dismissLabel ?? 'Dismissed'}: ${groupTitle(group)}`, {
			run: async () => {
				await this.deps.dismissals.remove(entries);
				this.deps.counts.adjust(+1);
				await this.reload();
				void this.deps.counts.refresh();
			},
			undone: `Back on the list: ${groupTitle(group)}`,
		});
		return next === group.id ? null : next;
	}

	#applyGroupDismissed(group: ProblemGroup, direction: 1 | -1, at?: number): void {
		const overview = this.overview;
		if (overview) {
			overview.counts[group.kind] = Math.max(0, (overview.counts[group.kind] ?? 0) + direction);
			overview.total = Math.max(0, overview.total + direction);
			overview.dismissed = Math.max(
				0,
				overview.dismissed - direction * groupDismissals(group).length
			);
		}
		this.deps.counts.adjust(direction);
		if (direction === -1) this.groupRows = this.groupRows.filter((g) => g.id !== group.id);
		else if (!this.groupRows.some((g) => g.id === group.id)) {
			const list = [...this.groupRows];
			list.splice(
				at === undefined ? list.length : Math.max(0, Math.min(at, list.length)),
				0,
				group
			);
			this.groupRows = list;
		}
	}

	/** Move the shown numbers and the open list by one dismissed (-1) or brought back (+1) row. */
	#applyDismissed(row: ProblemRow, direction: 1 | -1, at?: number): void {
		const overview = this.overview;
		if (overview) {
			overview.counts[row.kind] = Math.max(0, (overview.counts[row.kind] ?? 0) + direction);
			overview.total = Math.max(0, overview.total + direction);
			overview.dismissed = Math.max(0, overview.dismissed - direction);
		}
		this.deps.counts.adjust(direction);
		if (direction === -1) this.rows = this.rows.filter((r) => r.itemId !== row.itemId);
		else if (!this.rows.some((r) => r.itemId === row.itemId)) {
			const rows = [...this.rows];
			rows.splice(at === undefined ? rows.length : Math.max(0, Math.min(at, rows.length)), 0, row);
			this.rows = rows;
		}
	}

	/** Read every dismissal and the names of what they are about. */
	async loadDismissed(): Promise<void> {
		const list = await this.deps.dismissals.list();
		// A pair (Likely duplicate, Messy locations) is named by both its subjects; others by their first subject.
		const names = await Promise.all(
			list.map(async (d) => {
				if (d.kind === 'shared_asset_id') return d.subject[0]; // the number names itself
				if (TAG_DISMISSALS.has(d.kind)) {
					const found = await Promise.all(
						d.subject.map((id) => this.deps.tagName(id).catch(() => null))
					);
					return found.map((n) => n ?? 'A Tag that is gone').join(' and ');
				}
				const found = await Promise.all(
					(PAIR_KINDS.has(d.kind) ? d.subject : d.subject.slice(0, 1)).map((id) =>
						this.deps.holderName(id).catch(() => null)
					)
				);
				return found.map((n) => n ?? 'An item that is gone').join(' and ');
			})
		);
		this.dismissedEntries = list.map((dismissal, i) => ({
			dismissal,
			kind: PROBLEM_OF_KIND[dismissal.kind]
				? kindOfProblem(dismissal.kind as ItemProblem)
				: CLEANUP_KINDS.find((k) => k.dismissals?.includes(dismissal.kind)),
			name: names[i],
		}));
		this.dismissedLoaded = true;
	}

	/** Rename a Tag, then read the numbers and the list again; throws the server's refusal. */
	async renameTag(tagId: string, name: string): Promise<void> {
		await this.deps.tags.rename(tagId, name);
		await this.reload();
	}

	/** Delete a Tag (Homebox takes it off its items), then read the numbers and the list again. */
	async deleteTag(tagId: string, opts: { onlyIfUnused?: boolean } = {}): Promise<void> {
		await this.deps.tags.remove(tagId, { onlyIfUnused: opts.onlyIfUnused ?? false });
		await this.reload();
	}

	/** Bring one dismissal back: it is a problem again, in the counts and the list. */
	async restore(entry: DismissedEntry): Promise<void> {
		await this.deps.dismissals.remove([entry.dismissal]);
		this.dismissedEntries = this.dismissedEntries.filter((e) => e !== entry);
		// A pair's restore changes a group count by an unknown amount: the refresh below corrects it.
		if (entry.dismissal.subject.length === 1) this.deps.counts.adjust(+1);
		await this.reload();
		void this.deps.counts.refresh();
	}
}

export const cleanupPage = new CleanupPage({
	overview: (scope) => cleanup.overview(scope),
	rows: async (problem, scope) => (await cleanup.items(problem, { scope })).rows,
	groups: async (kind, scope) => (await cleanup.groups(kind, { scope })).groups,
	dismissals: {
		list: async () => (await cleanup.dismissals.list()).dismissals,
		add: (list) => cleanup.dismissals.add(list),
		remove: (list) => cleanup.dismissals.remove(list),
	},
	holderName: async (id) => (await entities.get(id)).name,
	tagName: async (id) => (await tagsApi.list()).find((t) => t.id === id)?.name ?? null,
	tags: {
		rename: async (id, name) => {
			await tagsApi.rename(id, name);
			refreshAfterTagWrite();
		},
		remove: async (id, opts) => {
			await tagsApi.remove(id, opts);
			refreshAfterTagWrite();
		},
	},
	scopePath: async (id) => {
		const found = (await locations.overview()).locations.find((l) => l.id === id);
		return found ? found.path.map((s) => s.name) : null;
	},
	counts: cleanupCounts,
	undoToast: undoableToast,
});
