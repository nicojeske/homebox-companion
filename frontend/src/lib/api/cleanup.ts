/**
 * Cleanup API (spec #45, `server/api/cleanup.py`): the group's data-quality problems from the
 * search index, and the Dismissals that silence them. `scope` is a location id (`?in=`): nested.
 */
import { request } from './client';
import type { ItemProblem } from './items';

export interface RoomCount {
	/** A Room's location id, or `none` for items whose location reaches no Room. */
	id: string;
	name: string;
	count: number;
}

/** `GET /cleanup`: counts per server kind (each item problem counts 1), per Room, and dismissed. */
export interface CleanupOverview {
	counts: Record<string, number>;
	total: number;
	rooms: Record<string, RoomCount[]>;
	/** Dismissals in effect; never scoped. */
	dismissed: number;
	building: boolean;
}

/** One item with one open problem (`GET /cleanup/items`). */
export interface ProblemRow {
	kind: ItemProblem;
	itemId: string;
	name: string;
	imageId: string | null;
	assetId: string;
	/** The item's place as names, Rooms first. */
	path: string[];
	room: { id: string; name: string } | null;
	/** Vague name: why ("generic word", "shared with 3 items"). */
	reason: string | null;
	reasonKind: string | null;
	sharedWith: number;
}

/** A desk kind that is a list of groups, by the server's name (`GET /cleanup/groups?kind=`). */
export type GroupKind = 'duplicate' | 'location' | 'messy_tag' | 'shared_asset_id';

/** One item of a group. */
export interface GroupMember {
	itemId: string;
	name: string;
	imageId: string | null;
	assetId: string;
	path: string[];
	room: { id: string; name: string } | null;
	/** Shared asset ID: the holder is a location (`itemId` is its id). */
	isLocation?: boolean;
	/** Shared asset ID: a Gone item (it still holds the number). */
	gone?: boolean;
}

/** A holder whose number a Shared asset ID fix cleared: `assetId` (a number) is what Undo puts back. */
export interface ClearedHolder {
	id: string;
	name: string;
	isLocation: boolean;
	assetId: number;
}

/** One location of a Messy locations group: `path` names, Rooms first, itself last; `itemCount`
 * the items in it and below it (gone ones not), `goneCount` the gone ones. */
export interface GroupPlace {
	id: string;
	name: string;
	path: string[];
	itemCount: number;
	goneCount: number;
	/** The locations directly under it: one that holds only a sub-location is not empty. */
	subCount: number;
}

/** One Tag of a Messy tags set and how many items carry it (Gone ones included). */
export interface TagMember {
	tagId: string;
	name: string;
	itemCount: number;
}

/** One open group of a desk kind. `id` is the route subject; `reasons` say why the members link
 * (Likely duplicate: `barcode`, `serial`, `name`; Messy locations: `name` for a set, `empty`).
 * Likely duplicates list `members` (items), Messy locations `places`. */
export interface ProblemGroup {
	kind: GroupKind;
	id: string;
	members: GroupMember[];
	/** Messy tags: the Tags of a set (`reasons` `name`) or the one Unused tag (`unused`); `members` is empty. */
	tags?: TagMember[];
	reasons: string[];
	places: GroupPlace[];
}

/** A Dismissal; `kind` is the server's (`not_tagged`, `no_photo`, `vague_name`, `catch_all`, ...). */
export interface Dismissal {
	kind: string;
	subject: string[];
	note?: string;
}

/** The steps of the duplicate keep, in the order the server runs them. */
export type KeepStep = 'attachments' | 'asset_ids' | 'write' | 'children' | 'delete';

export interface KeepMoveBody {
	key: string;
	value: string;
	raw?: string | Record<string, string>;
}

/** `POST /cleanup/duplicates/keep`: the Keep summary's plan; `done` and `copied` are a Retry's. */
export interface KeepRequestBody {
	keptId: string;
	deleteIds: string[];
	fills: KeepMoveBody[];
	takes: KeepMoveBody[];
	addTagIds: string[];
	attachments: { fromId: string; attachmentId: string }[];
	assetId: string | null;
	done: KeepStep[];
	copied: string[];
}

export interface KeepStepResult {
	step: KeepStep;
	status: 'done' | 'failed' | 'skipped';
	detail: string;
	/** `attachments`: every attachment id copied so far. */
	copied: string[];
}

export interface KeepResult {
	ok: boolean;
	steps: KeepStepResult[];
}

const NO_ROOM = 'none';
export { NO_ROOM };

function query(params: Record<string, string | null | undefined>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
	const qs = search.toString();
	return qs ? `?${qs}` : '';
}

export const cleanup = {
	overview: (scope?: string | null, signal?: AbortSignal) =>
		request<CleanupOverview>(`/cleanup${query({ in: scope })}`, { signal }),

	/** The open rows of one item kind, optionally of one Room. */
	items: (
		kind: ItemProblem,
		opts: { room?: string; scope?: string | null } = {},
		signal?: AbortSignal
	) =>
		request<{ rows: ProblemRow[] }>(
			`/cleanup/items${query({ kind, room: opts.room, in: opts.scope })}`,
			{ signal }
		),

	/** A desk kind's open groups, optionally only those with a member inside `scope`. */
	groups: (kind: GroupKind, opts: { scope?: string | null } = {}, signal?: AbortSignal) =>
		request<{ groups: ProblemGroup[] }>(`/cleanup/groups${query({ kind, in: opts.scope })}`, {
			signal,
		}),

	/** Keep one item of a Likely duplicate group and delete the others (always 200: read `steps`). */
	keep: (body: KeepRequestBody) =>
		request<KeepResult>('/cleanup/duplicates/keep', { method: 'POST', body: JSON.stringify(body) }),

	sharedAssetId: {
		/** Tag is on this one (`carrierId`) or On none of them (`null`): clear the other holders. */
		fix: (assetId: string, carrierId: string | null) =>
			request<{ assetId: string; cleared: ClearedHolder[] }>('/cleanup/shared-asset-id', {
				method: 'POST',
				body: JSON.stringify({ assetId, carrierId }),
			}),
		/** Undo: put the numbers back. */
		restore: (restore: { id: string; assetId: number }[]) =>
			request<unknown>('/cleanup/shared-asset-id/restore', {
				method: 'POST',
				body: JSON.stringify({ restore }),
			}),
	},

	dismissals: {
		list: (signal?: AbortSignal) =>
			request<{ dismissals: Dismissal[]; names: Record<string, string> }>('/cleanup/dismissals', {
				signal,
			}),
		/** Dismiss every listed problem in one call. */
		add: (dismissals: Dismissal[]) =>
			request<{ count: number }>('/cleanup/dismissals', {
				method: 'POST',
				body: JSON.stringify({ dismissals }),
			}),
		/** Restore every listed one in one call (the Undo of a dismiss). */
		remove: (dismissals: Dismissal[]) =>
			request<{ count: number }>('/cleanup/dismissals', {
				method: 'DELETE',
				body: JSON.stringify({ dismissals }),
			}),
	},
};
