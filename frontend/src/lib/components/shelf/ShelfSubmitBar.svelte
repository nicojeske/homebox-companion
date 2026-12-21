<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { openDone } from '$lib/shelf/navigate';
	import { blockerLine, submitState } from '$lib/shelf/submit';
	import { shelfDuplicates } from '$lib/workflows/shelfDuplicates.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';

	/**
	 * Review's sticky bar (spec #46, #171): Submit all n with progress ("Adding 4 of 12…"), the
	 * blockers line above it ("2 need a look before Submit all (Likely duplicate, No name)"),
	 * "k failed · Retry failed" after a run that had failures, and Done when every item exists
	 * or the failed cards were left out (cards with photos owed keep their own Retry). Print n (#179) joins it.
	 */
	const state = $derived(
		shelfSession.record ? submitState(shelfSession.record, shelfDuplicates.results) : null
	);
	const line = $derived(state ? blockerLine(state) : null);
	const failed = $derived(state?.failed.length ?? 0);
	/** Every item exists (some photos may be owed, or the failed cards were left out): Done opens. */
	const allAdded = $derived(!!state?.allAdded);

	async function go(): Promise<void> {
		if (allAdded) return void (await openDone());
		if ((await shelfSubmit.run()) === 'done') await openDone();
	}
</script>

{#if state && state.included.length > 0}
	<div
		class="bottom-nav-offset sticky z-30 -mx-gutter space-y-xs border-t border-card-edge bg-oak-raised px-gutter py-sm font-interface lg:bottom-0 lg:mx-0 lg:rounded-card lg:border"
	>
		{#if line}
			<p class="text-center text-caption text-late-red" role="status">{line}</p>
		{:else if failed > 0 && !shelfSubmit.running}
			<p class="text-center text-caption text-late-red" role="status">{failed} failed</p>
		{/if}
		<Button
			variant="primary"
			full
			loading={shelfSubmit.running}
			disabled={shelfSubmit.running || (!allAdded && state.blocked.length > 0)}
			onclick={() => void go()}
		>
			{#if shelfSubmit.running && shelfSubmit.progress}
				Adding {shelfSubmit.progress.current} of {shelfSubmit.progress.total}…
			{:else if allAdded}
				Done
			{:else if failed > 0}
				Retry failed
			{:else}
				Submit all {state.waiting.length}
			{/if}
		</Button>
	</div>
{/if}
