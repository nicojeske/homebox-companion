<script lang="ts">
	/**
	 * The bulk runner's sheets (spec #44, Selection; DESIGN.md Result sheet), mounted once in the
	 * layout so a result sheet that comes back after a reload shows on any screen:
	 * - the confirm sheet: count, destination, side effects and skips, and a button naming the
	 *   action ("Move 12"). Nothing is written before it is pressed;
	 * - the result sheet: while it runs a 4px brass progress bar and "18 of 40", afterwards typed
	 *   counts, failed and not done items by name and reason, then Retry failed, Undo and Done;
	 * - "Stop after the current items?" when the sheet is closed or the screen left mid-run.
	 * It reads everything from the runner; any screen starts a run with `runner.propose(...)`.
	 */
	import { onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { confirmFor } from '$lib/services/bulkActions';
	import { bulkRunner, type BulkRunner } from '$lib/services/bulkRunner.svelte';

	let { runner = bulkRunner }: { runner?: BulkRunner } = $props();

	const confirmation = $derived(
		runner.pending ? confirmFor(runner.pending.spec, runner.pending.targets) : null
	);
	const counts = $derived(runner.counts);
	const run = $derived(runner.run);
	const percent = $derived(
		runner.progress.total === 0
			? 0
			: Math.round((runner.progress.finished / runner.progress.total) * 100)
	);
	const title = $derived(
		!run
			? ''
			: run.undoing
				? `Undoing: ${run.spec.name}`
				: runner.running
					? run.spec.title
					: run.spec.name
	);

	/** Typed counts for the result: done / skipped / failed (and not done), or the undo's. */
	const tallies = $derived.by(() => {
		if ('undone' in counts) {
			return [
				{ label: 'undone', n: counts.undone },
				{ label: 'failed', n: counts.failed },
			];
		}
		return [
			{ label: 'done', n: counts.done },
			{ label: 'skipped', n: counts.skipped },
			{ label: 'failed', n: counts.failed },
			...(counts.notDone > 0 ? [{ label: 'not done', n: counts.notDone }] : []),
		];
	});

	let stopAsk = $state(false);
	/** Where the user was heading when the screen was left mid-run. */
	let leaveTo: URL | null = null;

	onMount(() => void runner.restore());

	// Leaving the screen mid-run asks first; closing or reloading the tab uses the browser's prompt.
	beforeNavigate((nav) => {
		if (!runner.running) return;
		nav.cancel();
		if (nav.willUnload) return;
		leaveTo = nav.to?.url ?? null;
		stopAsk = true;
	});

	function requestClose(): void {
		if (runner.running) stopAsk = true;
		else void runner.close();
	}

	async function stop(): Promise<void> {
		stopAsk = false;
		await runner.stop();
		const to = leaveTo;
		leaveTo = null;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- `to` is the URL the navigation already resolved
		if (to) await goto(to);
	}
</script>

<Sheet
	bind:open={() => confirmation !== null, () => {}}
	title={confirmation?.title ?? ''}
	onclose={() => runner.cancelPending()}
>
	{#if confirmation}
		<div class="space-y-lg">
			<p class="text-body font-bold">{confirmation.headline}</p>
			{#each confirmation.lines as line (line)}
				<p class="text-body text-ink-faded">{line}</p>
			{/each}
			<div class="flex flex-col gap-md">
				<Button full onclick={() => void runner.confirm()}>{confirmation.button}</Button>
				<Button full variant="text" onclick={() => runner.cancelPending()}>Cancel</Button>
			</div>
		</div>
	{/if}
</Sheet>

<!-- The result sheet stays open on its own: only Done (or Stop, then Done) closes it. -->
<Sheet bind:open={() => runner.open, () => {}} {title} onclose={requestClose}>
	{#if run}
		<div class="space-y-lg" aria-live="polite">
			{#if runner.running}
				<div class="space-y-sm">
					<div
						class="h-1 overflow-hidden rounded-round bg-card-edge"
						role="progressbar"
						aria-valuemin={0}
						aria-valuemax={runner.progress.total}
						aria-valuenow={runner.progress.finished}
					>
						<div class="h-full bg-brass-fill" style:width="{percent}%"></div>
					</div>
					<p class="text-label text-ink-faded">
						{runner.progress.finished} of {runner.progress.total}
					</p>
				</div>
				<Button full variant="line" onclick={() => (stopAsk = true)}>Stop</Button>
			{:else}
				<ul class="flex flex-wrap gap-x-lg gap-y-xs font-record text-typed-entry">
					{#each tallies as tally (tally.label)}
						<li><strong>{tally.n}</strong> {tally.label}</li>
					{/each}
				</ul>
				{#if runner.problems.length > 0}
					<ul class="divide-y divide-card-edge rounded-control border border-card-edge">
						{#each runner.problems as problem (problem.id)}
							<li class="px-md py-sm">
								<span class="block truncate text-body font-bold">{problem.name}</span>
								<span class="block text-label text-late-red">
									{problem.kind === 'notDone' ? 'Not done' : 'Failed'}: {problem.reason}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
				<div class="flex flex-col gap-md">
					{#if runner.canRetry}
						<Button full variant="line" onclick={() => void runner.retry()}>Retry failed</Button>
					{/if}
					{#if runner.canUndo}
						<Button full variant="text" onclick={() => void runner.undo()}>Undo</Button>
					{/if}
					<Button full onclick={() => void runner.close()}>Done</Button>
				</div>
			{/if}
		</div>
	{/if}
</Sheet>

<ConfirmDialog
	open={stopAsk}
	title="Stop after the current items?"
	message="Writes already running finish. The rest are listed as not done and stay selected."
	confirmLabel="Stop"
	cancelLabel="Keep going"
	onConfirm={() => void stop()}
	onCancel={() => {
		stopAsk = false;
		leaveTo = null;
	}}
/>
