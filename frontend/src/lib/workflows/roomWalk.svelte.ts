/**
 * The Room walk's state (spec #45): one Room's three walk lists, the item that is up (the one
 * whose card is open) and what each scan does. A scanned item of this Room comes up; a spare
 * asset tag tags the item that is up; a location moves an item that is In a catch-all. The page
 * is a thin view; scans reach `handleCode` through the scan router, which warns with Open for
 * everything this turns down (`notForTask`).
 */
import { cleanup, type ProblemRow } from '$lib/api/cleanup';
import { entities } from '$lib/api/entities';
import { items, type ItemProblem } from '$lib/api/items';
import { locations } from '$lib/api/locations';
import { printer } from '$lib/api/printer';
import { WALK_KINDS, type CleanupKind } from '$lib/cleanup/kinds';
import { classifyWalkCode, type WalkCode } from '$lib/scan/walkCode';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { changeItemState } from '$lib/services/itemStateChange';
import { moveTag } from '$lib/services/moveTag';
import { tagWithSpare } from '$lib/services/spareTag';
import { showToast } from '$lib/stores/ui.svelte';
import { isTagged } from '$lib/utils/assetId';
import type { ScannedCode } from '$lib/utils/scanCode';

export interface RoomWalkDeps {
	classify(code: ScannedCode, raw: string): Promise<WalkCode>;
	roomName(roomId: string): Promise<string>;
	/** The Room's open rows of one walk problem. */
	rows(problem: ItemProblem, roomId: string): Promise<ProblemRow[]>;
	problems(itemId: string): Promise<ItemProblem[]>;
	item(itemId: string): Promise<{ assetId: string | null; roomId: string | null }>;
	checkAssetId(assetId: string, itemId: string): Promise<{ ok: boolean; message: string }>;
	tag(itemId: string, assetId: string): Promise<void>;
	/** Move a tag number off its holder onto an item, with the Undo toast. */
	moveTag(assetId: string, itemId: string): Promise<void>;
	/** Move with the Undo toast. */
	move(itemId: string, locationId: string): Promise<void>;
	/** A location's name and the catch-all it is or lies inside, if any. */
	target(locationId: string): Promise<{
		name: string;
		catchAll: { name: string; self: boolean } | null;
	}>;
	toast(message: string, type: 'success' | 'warning' | 'error'): void;
}

export interface WalkSection {
	kind: CleanupKind;
	rows: ProblemRow[];
}

export interface UpItem {
	itemId: string;
	name: string;
	/** Open walk problems; null while being read. */
	problems: ItemProblem[] | null;
}

const refuse = (message: string): TaskOutcome => ({ notForTask: message });

export class RoomWalk {
	roomId = $state('');
	name = $state('');
	status = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	sections = $state<WalkSection[]>([]);
	up = $state<UpItem | null>(null);
	/** A tag another item holds was scanned for the untagged item that is up: the in-use block. */
	inUse = $state<{ assetId: string; holder: { id: string; name: string } } | null>(null);
	#generation = 0;

	constructor(private deps: RoomWalkDeps) {}

	/** The item that is up has no open walk problem: "Nothing to fix ✓". */
	get nothingToFix(): boolean {
		return this.up?.problems?.length === 0;
	}

	get total(): number {
		return this.sections.reduce((n, s) => n + s.rows.length, 0);
	}

	async start(roomId: string): Promise<void> {
		const mine = ++this.#generation;
		this.roomId = roomId;
		this.status = 'loading';
		this.up = null;
		try {
			const [name] = await Promise.all([this.deps.roomName(roomId), this.#loadRows(mine)]);
			if (mine !== this.#generation) return;
			this.name = name;
			this.status = 'ready';
		} catch {
			if (mine === this.#generation) this.status = 'error';
		}
	}

	/** Read the lists and the open item's problems again, after a write. */
	async reload(): Promise<void> {
		const mine = this.#generation;
		try {
			await Promise.all([this.#loadRows(mine), this.#readUp()]);
		} catch {
			// The lists stay as they were.
		}
	}

	async #loadRows(mine: number): Promise<void> {
		const sections = await Promise.all(
			WALK_KINDS.map(async (kind) => ({
				kind,
				rows: kind.problem ? await this.deps.rows(kind.problem, this.roomId) : [],
			}))
		);
		if (mine === this.#generation) this.sections = sections;
	}

	async #readUp(): Promise<void> {
		const up = this.up;
		if (!up) return;
		const problems = await this.deps.problems(up.itemId);
		if (this.up?.itemId === up.itemId) this.up = { ...up, problems: this.#walkOnly(problems) };
	}

	#walkOnly(problems: ItemProblem[]): ItemProblem[] {
		const walk = WALK_KINDS.map((k) => k.problem);
		return problems.filter((p) => walk.includes(p));
	}

	/** Bring an item up (a scan, or a tap on a row). */
	async pick(itemId: string, name: string): Promise<void> {
		this.up = { itemId, name, problems: null };
		this.inUse = null;
		try {
			await this.#readUp();
		} catch {
			if (this.up?.itemId === itemId) this.up = { itemId, name, problems: null };
		}
	}

	async handleCode(code: ScannedCode, raw: string): Promise<TaskOutcome> {
		const found = await this.deps.classify(code, raw);
		if ('notForTask' in found) return found;
		switch (found.kind) {
			case 'item': {
				const room = found.roomId ?? (await this.deps.item(found.itemId)).roomId;
				if (room !== this.roomId) return refuse(`${found.name} is not in ${this.name}`);
				if (found.assetId && (await this.#holdsUpItemsTag(found.itemId))) {
					this.inUse = {
						assetId: found.assetId,
						holder: { id: found.itemId, name: found.name },
					};
					return true;
				}
				await this.pick(found.itemId, found.name);
				return true;
			}
			case 'spare':
				return this.#tag(found.assetId);
			case 'location':
				return this.#move(found.locationId);
		}
	}

	/** The scan was another item's tag while an untagged item is up: that is a tag in use, not a pick. */
	async #holdsUpItemsTag(holderId: string): Promise<boolean> {
		const up = this.up;
		if (!up || up.itemId === holderId) return false;
		return !isTagged((await this.deps.item(up.itemId)).assetId);
	}

	/** Move tag here, from the in-use block: the number leaves its holder for the item that is up. */
	async moveTagHere(): Promise<void> {
		const { up, inUse } = this;
		if (!up || !inUse) return;
		await this.deps.moveTag(inUse.assetId, up.itemId);
		this.inUse = null;
		await this.reload();
	}

	async #tag(assetId: string): Promise<TaskOutcome> {
		const up = this.up;
		const first = refuse('Scan or pick an untagged item first');
		if (!up) return first;
		if (isTagged((await this.deps.item(up.itemId)).assetId)) return first;
		const check = await this.deps.checkAssetId(assetId, up.itemId);
		if (!check.ok) return refuse(check.message);
		await this.deps.tag(up.itemId, assetId);
		this.deps.toast(`Tagged ${up.name} ${assetId}`, 'success');
		await this.reload();
		return true;
	}

	async #move(locationId: string): Promise<TaskOutcome> {
		const up = this.up;
		if (!up) return refuse('Scan or pick an item first');
		const target = await this.deps.target(locationId);
		if (target.catchAll) {
			return refuse(
				target.catchAll.self
					? `${target.name} is a catch-all`
					: `${target.name} is inside the catch-all ${target.catchAll.name}`
			);
		}
		const problems = up.problems ?? this.#walkOnly(await this.deps.problems(up.itemId));
		if (!problems.includes('catch_all')) return refuse(`${up.name} is not in a catch-all`);
		await this.deps.move(up.itemId, locationId);
		await this.reload();
		return true;
	}
}

export const roomWalk = new RoomWalk({
	classify: (code, raw) =>
		classifyWalkCode(
			code,
			{
				get: entities.get,
				holdersOf: entities.holdersOf,
				nextTag: async () => {
					try {
						return (await printer.get()).next_tag_number;
					} catch {
						return null;
					}
				},
			},
			raw
		),
	roomName: async (id) => (await entities.get(id)).name,
	rows: async (problem, roomId) => (await cleanup.items(problem, { scope: roomId })).rows,
	problems: async (id) => (await items.problems(id)).problems,
	item: async (id) => {
		const found = await items.get(id);
		return { assetId: found.assetId, roomId: found.path[0]?.id ?? null };
	},
	checkAssetId: async (assetId, itemId) => {
		const answer = await items.checkAssetId(assetId, itemId);
		return { ok: answer.ok, message: answer.ok ? '' : answer.message };
	},
	tag: tagWithSpare,
	moveTag: (assetId, itemId) => moveTag(assetId, itemId),
	move: async (itemId, locationId) => {
		await changeItemState(
			itemId,
			(id) => items.move(id, locationId),
			() => {}
		);
	},
	target: async (id) => {
		const all = (await locations.overview()).locations;
		const found = all.find((l) => l.id === id);
		if (!found) return { name: 'That location', catchAll: null };
		const flagged = found.path.map((p) => all.find((l) => l.id === p.id)).find((l) => l?.catchAll);
		return {
			name: found.name,
			catchAll: flagged ? { name: flagged.name, self: flagged.id === id } : null,
		};
	},
	toast: (message, type) => showToast(message, type),
});
