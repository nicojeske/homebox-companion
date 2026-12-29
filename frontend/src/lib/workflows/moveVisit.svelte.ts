/**
 * The Move visit that outlives the Move screen (#213 G5): a detour to an item, location, product
 * barcode or tag page keeps it (rows, count, Destination, waiting items), and coming back resumes
 * it. So does the Search that Open on a refused code leads to (and what is opened from there),
 * until Move is back. It ends with Done, or on leaving for anywhere else. `MoveVisitGuard` (root layout) reports
 * every navigation here and asks before one that would drop waiting or unfiled items.
 * A collection switch and a sign-out forget it (`forgetMoves`); an expired session does not, and
 * `claimMoves` forgets it when somebody else signs in.
 */
import { undoStore } from '$lib/services/undoStore.svelte';
import type { MoveTask } from './moveTask.svelte';

/** One navigation, by pathname; `type` is SvelteKit's ('popstate' is Back or Forward). */
export interface Move {
	from: string | null;
	to: string;
	type: string;
}

const MOVE = '/move';
const SEARCH = '/search';
const DETOURS = /^\/(items|locations|barcode|tag)\/./;

export class MoveVisit {
	#task: MoveTask | null = null;
	/** The next navigation ends the visit, wherever it goes. */
	#ending: 'done' | 'leave' | null = null;
	/** The next navigation is Open's, from a refused code to Search. */
	#opening = false;
	/** The visit went to Search that way and is not back on Move yet. */
	#searching = $state(false);

	/** Search shows the way back to Move. */
	get searching(): boolean {
		return this.#searching;
	}

	/** Open on a code the task refused is about to show Search. */
	openingSearch(): void {
		if (this.#task) this.#opening = true;
	}

	get task(): MoveTask | null {
		return this.#task;
	}

	hold(task: MoveTask): void {
		this.#task = task;
		this.#ending = null;
		this.#opening = false;
	}

	/** Done was tapped. */
	done(): void {
		this.#ending = 'done';
	}

	/** The question was answered with Leave. */
	confirmLeave(): void {
		this.#ending ??= 'leave';
	}

	/** The question was answered with Stay: it also calls off a Done. */
	stay(): void {
		this.#ending = null;
	}

	/** Whether the visit goes on after this navigation. Back from Move itself leaves it. */
	keeps({ from, to, type }: Move): boolean {
		if (this.#ending) return false;
		if (to === MOVE) return true;
		if (to === SEARCH) {
			// Opened from Move, or returned to from what was opened there.
			if (from === MOVE) return this.#opening;
			return this.#searching && (from === SEARCH || type === 'popstate');
		}
		return DETOURS.test(to) && !(from === MOVE && type === 'popstate');
	}

	async navigated(navigation: Move): Promise<void> {
		const task = this.#task;
		if (!task) return;
		const kept = this.keeps(navigation);
		this.#opening = false;
		if (kept) {
			if (navigation.to === SEARCH) this.#searching = true;
			if (navigation.to === MOVE) this.#searching = false;
			return;
		}
		// Leaving the finish screen by any way is Done.
		const done = this.#ending === 'done' || task.finishing;
		this.discard();
		await (done ? task.finish() : task.leave());
	}

	discard(): void {
		this.#task = null;
		this.#ending = null;
		this.#opening = false;
		this.#searching = false;
	}
}

export const moveVisit = new MoveVisit();

/**
 * `email` is signed in (or its session just ran out): the Move data is theirs from now on. Data of
 * somebody else is forgotten first. `previous`: who was signed in until now, the owner of data
 * stored without one.
 */
export async function claimMoves(email: string, previous: string | null = null): Promise<void> {
	if (previous && !(await undoStore.ownedByOther(previous))) await undoStore.claim(previous);
	if (await undoStore.ownedByOther(email)) await forgetMoves();
	await undoStore.claim(email);
}

/**
 * A collection switch or a sign-out: waiting items, held codes, the log and the Destination of one
 * collection must never be used in another. The task is emptied in place, as the Move screen may
 * be on it.
 */
export async function forgetMoves(): Promise<void> {
	moveVisit.task?.reset();
	await undoStore.clear();
}
