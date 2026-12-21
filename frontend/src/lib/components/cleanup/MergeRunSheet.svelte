<script lang="ts">
	/**
	 * The merge runner's result sheet (spec #45; DESIGN.md Result sheet), mounted once in the layout
	 * so a run survives leaving the Cleanup screen: while it runs a 4px brass progress bar and
	 * "18 of 40", afterwards typed counts, the failed and not done items by name and reason, Retry
	 * failed and Done. A merge has no Undo. Reads everything from the `MergeRunner`.
	 */
	import { beforeNavigate, goto } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { mergeRunner, type MergeRunner } from '$lib/services/mergeRunner.svelte';

	let { runner = mergeRunner }: { runner?: MergeRunner } = $props();

	const run = $derived(runner.run);
	const counts = $derived(runner.counts);
	const percent = $derived(
		runner.progress.total === 0
			? 0
			: Math.round((runner.progress.finished / runner.progress.total) * 100)
	);
	const tallies = $derived([
		{ label: 'moved', n: counts.done },
		{ label: 'skipped', n: counts.skipped },
		{ label: 'failed', n: counts.failed },
		...(counts.notDone > 0 ? [{ label: 'not done', n: counts.notDone }] : []),
	]);

	let stopAsk = $state(false);
	let leaveTo: URL | null = null;

	beforeNavigate((nav) => {
		if (!runner.running) return;
		nav.cancel();
		if (nav.willUnload) return;
		leaveTo = nav.to?.url ?? null;
		stopAsk = true;
	});

	function requestClose(): void {
		if (runner.running) stopAsk = true;
		else runner.close();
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

<!-- The result sheet stays open on its own: only Done (or Stop, then Done) closes it. -->
<Sheet
	bind:open={() => runner.open, () => {}}
	title={!run ? '' : runner.running ? run.job.title : run.job.name}
	onclose={requestClose}
>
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
				{#if run.finished}
					<p class="text-body font-bold text-ink">{run.job.doneText}</p>
				{/if}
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
					<Button full onclick={() => runner.close()}>Done</Button>
				</div>
			{/if}
		</div>
	{/if}
</Sheet>

<ConfirmDialog
	open={stopAsk}
	title="Stop after the current items?"
	message="Writes already running finish. Nothing is deleted until every item has moved."
	confirmLabel="Stop"
	cancelLabel="Keep going"
	onConfirm={() => void stop()}
	onCancel={() => {
		stopAsk = false;
		leaveTo = null;
	}}
/>
