/**
 * The N-way merge's pick -> survivor -> summary flow (spec #45, Merge tags / Merge locations):
 * 1. **Pick** two or more candidates, with search;
 * 2. **Survivor**: which one stays (pre-picked: the one with the most items) and its final name;
 *    "+ Add another" goes back to picking and keeps the picks;
 * 3. **Summary**: what will move and be deleted; its button hands the job to the merge runner
 *    (`mergeRunner.svelte.ts`), which shows progress and the result.
 *
 * It knows nothing about Tags: a `MergeKind` says what the candidates are, how to read the items
 * of one, which picks are refused, what the summary says and what the job is. Locations plug in
 * with their own kind (and their own flow instance); `MergeFlowSheet.svelte` draws any of them.
 */
import {
	buildPlan,
	defaultSurvivor,
	type MergeCandidate,
	type MergeItem,
	type MergePlan,
} from '$lib/cleanup/merge/plan';
import { mergeRunner, type MergeJob } from '$lib/services/mergeRunner.svelte';
import { errorMessage } from '$lib/utils/errorMessage';

export interface MergeKind {
	/** "tag", "location": used in the sheet's words. */
	noun: string;
	/** The sheet's title: "Merge tags". */
	title: string;
	/** Everything that can be picked. */
	loadCandidates(): Promise<MergeCandidate[]>;
	/** What has to move off one candidate once it is merged away (read fresh each time). */
	loadItems(id: string): Promise<MergeItem[]>;
	/** Why `candidate` cannot be picked next to the current picks, or null. */
	refuse?(candidate: MergeCandidate, picked: readonly MergeCandidate[]): string | null;
	/** The summary step's sentence. */
	summary(plan: MergePlan): string;
	/** The runner's job for a plan. */
	job(plan: MergePlan): MergeJob;
}

export type MergeStep = 'pick' | 'survivor' | 'summary';

export class MergeFlow {
	open = $state(false);
	step = $state<MergeStep>('pick');
	candidates = $state<MergeCandidate[]>([]);
	query = $state('');
	pickedIds = $state<string[]>([]);
	survivorId = $state('');
	finalName = $state('');
	/** Items of each picked candidate, read when the survivor step opened. */
	items = $state<Record<string, MergeItem[]>>({});
	loading = $state(false);
	error = $state<string | null>(null);

	#nameFollowsSurvivor = true;

	constructor(
		private kind: MergeKind,
		private runner: { begin(job: MergeJob): unknown } = mergeRunner
	) {}

	get title(): string {
		return this.kind.title;
	}

	get noun(): string {
		return this.kind.noun;
	}

	get picked(): MergeCandidate[] {
		return this.pickedIds.flatMap((id) => this.candidates.find((c) => c.id === id) ?? []);
	}

	/** The candidates the search shows (picked ones always stay on the list). */
	get visible(): MergeCandidate[] {
		const q = this.query.trim().toLowerCase();
		if (!q) return this.candidates;
		return this.candidates.filter(
			(c) => c.name.toLowerCase().includes(q) || this.pickedIds.includes(c.id)
		);
	}

	get canContinue(): boolean {
		return this.pickedIds.length >= 2 && !this.loading;
	}

	/** Items per picked candidate, for the survivor step's lines. */
	get counts(): Record<string, number> {
		return Object.fromEntries(this.pickedIds.map((id) => [id, this.items[id]?.length ?? 0]));
	}

	get plan(): MergePlan {
		return buildPlan(this.picked, this.survivorId, this.finalName, this.items);
	}

	get summary(): string {
		return this.kind.summary(this.plan);
	}

	refusal(id: string): string | null {
		const candidate = this.candidates.find((c) => c.id === id);
		if (!candidate || this.pickedIds.includes(id)) return null;
		return this.kind.refuse?.(candidate, this.picked) ?? null;
	}

	/** Open the flow on the pick step; `preselected` are ticked already. */
	async start(preselected: readonly string[] = []): Promise<void> {
		this.open = true;
		this.step = 'pick';
		this.query = '';
		this.error = null;
		this.pickedIds = [...preselected];
		this.survivorId = '';
		this.finalName = '';
		this.items = {};
		this.#nameFollowsSurvivor = true;
		this.loading = true;
		try {
			this.candidates = await this.kind.loadCandidates();
			this.pickedIds = this.pickedIds.filter((id) => this.candidates.some((c) => c.id === id));
		} catch (error) {
			this.error = errorMessage(error, `Could not read the ${this.kind.noun}s`);
		} finally {
			this.loading = false;
		}
	}

	toggle(id: string): void {
		if (this.pickedIds.includes(id)) {
			this.pickedIds = this.pickedIds.filter((p) => p !== id);
		} else if (!this.refusal(id)) {
			this.pickedIds = [...this.pickedIds, id];
		}
	}

	/** Continue: pick -> survivor (reads the items) -> summary. */
	async next(): Promise<void> {
		this.error = null;
		if (this.step === 'pick') {
			if (!this.canContinue) return;
			this.loading = true;
			try {
				const read = await Promise.all(
					this.pickedIds.map(async (id) => [id, await this.kind.loadItems(id)] as const)
				);
				this.items = Object.fromEntries(read);
			} catch (error) {
				this.error = errorMessage(error, 'Could not read the items');
				return;
			} finally {
				this.loading = false;
			}
			if (!this.pickedIds.includes(this.survivorId)) {
				this.survivorId = defaultSurvivor(this.picked, this.items);
				this.finalName = this.candidates.find((c) => c.id === this.survivorId)?.name ?? '';
				this.#nameFollowsSurvivor = true;
			}
			this.step = 'survivor';
		} else if (this.step === 'survivor') {
			this.step = 'summary';
		}
	}

	chooseSurvivor(id: string): void {
		this.survivorId = id;
		if (this.#nameFollowsSurvivor) {
			this.finalName = this.candidates.find((c) => c.id === id)?.name ?? '';
		}
	}

	/** The final name was typed: it no longer follows the survivor. */
	setFinalName(name: string): void {
		this.finalName = name;
		this.#nameFollowsSurvivor = false;
	}

	/** "+ Add another": back to picking, the picks stay. */
	addAnother(): void {
		this.step = 'pick';
	}

	back(): void {
		if (this.step === 'summary') this.step = 'survivor';
		else if (this.step === 'survivor') this.step = 'pick';
	}

	/** The summary's button: close the flow and run. */
	run(): void {
		const job = this.kind.job(this.plan);
		this.close();
		this.runner.begin(job);
	}

	close(): void {
		this.open = false;
	}
}
