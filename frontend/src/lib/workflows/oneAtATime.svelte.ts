/**
 * One at a time (spec #45): go through the open problems of the chosen kinds, one card each. The
 * queue is computed when it starts (`lib/cleanup/queue.ts`); a fix or dismissal moves on
 * (`advance`), Skip and Back step without changing anything and Skip is counted, and an entry
 * fixed elsewhere is dropped when reached (`stillOpen`). The scope is a plain argument, so a Room
 * walk can start one over its own kinds.
 */
import { ApiError } from '$lib/api/client';
import { cleanup, type GroupKind, type ProblemGroup, type ProblemRow } from '$lib/api/cleanup';
import { items, type ItemProblem } from '$lib/api/items';
import { kindById, type CleanupKindId } from '$lib/cleanup/kinds';
import { buildQueue, type QueueEntry, type QueueScope } from '$lib/cleanup/queue';

export interface OneAtATimeDeps {
	rows(problem: ItemProblem, scope: string | null): Promise<ProblemRow[]>;
	groups(kind: GroupKind, scope: string | null): Promise<ProblemGroup[]>;
	/** Whether the entry is still a problem (it may have been fixed elsewhere). */
	stillOpen(entry: QueueEntry, scope: string | null): Promise<boolean>;
}

export class OneAtATime {
	scope = $state<QueueScope>({ kinds: [], room: null, in: null });
	entries = $state<QueueEntry[]>([]);
	/** Index of the current entry; `entries.length` once the end is reached. */
	pos = $state(0);
	status = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	#skipped = $state<string[]>([]);
	#gone = $state<string[]>([]);
	#generation = 0;

	constructor(private deps: OneAtATimeDeps) {}

	get current(): QueueEntry | undefined {
		return this.entries[this.pos];
	}
	/** "k" of "k of n". */
	get number(): number {
		return Math.min(this.pos + 1, this.entries.length);
	}
	/** "n" of "k of n": the queue as it was computed. */
	get total(): number {
		return this.entries.length;
	}
	get skipped(): number {
		return this.#skipped.length;
	}
	get finished(): boolean {
		return this.status === 'ready' && this.pos >= this.entries.length;
	}
	/** How an entry stands in the list beside the card. */
	stateOf(entry: QueueEntry): 'current' | 'skipped' | 'gone' | 'open' {
		if (entry === this.current) return 'current';
		if (this.#skipped.includes(entry.key)) return 'skipped';
		if (this.#gone.includes(entry.key)) return 'gone';
		return 'open';
	}

	async start(scope: QueueScope): Promise<void> {
		const mine = ++this.#generation;
		this.scope = scope;
		this.status = 'loading';
		this.entries = [];
		this.pos = 0;
		this.#skipped = [];
		this.#gone = [];
		const rows: Partial<Record<CleanupKindId, ProblemRow[]>> = {};
		const groups: Partial<Record<CleanupKindId, ProblemGroup[]>> = {};
		try {
			await Promise.all(
				scope.kinds.map(async (id) => {
					const kind = kindById(id);
					if (kind?.groups) groups[id] = await this.deps.groups(kind.groups, scope.in);
					else if (kind?.problem) rows[id] = await this.deps.rows(kind.problem, scope.in);
				})
			);
		} catch {
			if (mine === this.#generation) this.status = 'error';
			return;
		}
		if (mine !== this.#generation) return;
		this.entries = buildQueue({ kinds: scope.kinds, rows, groups, room: scope.room });
		this.status = 'ready';
	}

	/** The current one is fixed or dismissed: on to the next. */
	async advance(): Promise<void> {
		const entry = this.current;
		if (!entry) return;
		this.#skipped = this.#skipped.filter((k) => k !== entry.key);
		await this.#move(1);
	}

	async skip(): Promise<void> {
		const entry = this.current;
		if (!entry) return;
		if (!this.#skipped.includes(entry.key)) this.#skipped = [...this.#skipped, entry.key];
		await this.#move(1);
	}

	/** One back, to the nearest entry still open; stays put when there is none. */
	async back(): Promise<void> {
		await this.#move(-1);
	}

	async goTo(index: number): Promise<void> {
		if (index < 0 || index >= this.entries.length) return;
		this.pos = index;
	}

	/** The open item changed: when its problem is gone, move on. */
	async afterChange(): Promise<void> {
		const entry = this.current;
		if (!entry || (await this.deps.stillOpen(entry, this.scope.in))) return;
		await this.advance();
	}

	async #move(direction: 1 | -1): Promise<void> {
		const mine = this.#generation;
		for (let i = this.pos + direction; i >= 0 && i < this.entries.length; i += direction) {
			const entry = this.entries[i];
			if (await this.deps.stillOpen(entry, this.scope.in)) {
				if (mine === this.#generation) this.pos = i;
				return;
			}
			if (!this.#gone.includes(entry.key)) this.#gone = [...this.#gone, entry.key];
		}
		if (direction === 1 && mine === this.#generation) this.pos = this.entries.length;
	}
}

export const oneAtATime = new OneAtATime({
	rows: async (problem, scope) => (await cleanup.items(problem, { scope })).rows,
	groups: async (kind, scope) => (await cleanup.groups(kind, { scope })).groups,
	stillOpen: async (entry, scope) => {
		if (entry.group) {
			const found = await cleanup.groups(entry.group.kind, { scope });
			return found.groups.some((g) => g.id === entry.group?.id);
		}
		const problem = entry.row?.kind;
		if (!entry.itemId || !problem) return true;
		try {
			return (await items.problems(entry.itemId)).problems.includes(problem);
		} catch (err) {
			// A deleted item is not a problem to fix; any other failure keeps it in the queue.
			return !(err instanceof ApiError && err.status === 404);
		}
	},
});
