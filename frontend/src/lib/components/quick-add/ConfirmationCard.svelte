<script lang="ts">
	import { Check } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import type { SavedItem } from '$lib/workflows/quickAdd.svelte';
	import { PROBLEM_LABELS } from './sourceLabels';

	/**
	 * What replaces the form after a save (spec #42): the name, location path and asset ID, the
	 * hints from the problems check as chips with where to fix them, then Open item and Add another.
	 */
	interface Props {
		saved: SavedItem;
		/** Photos given to upload, and how many are still waiting for a retry. */
		photos?: { total: number; failed: number };
		retrying?: boolean;
		onretry?: () => void;
		onopen: () => void;
		onadd: () => void;
	}

	let {
		saved,
		photos = { total: 0, failed: 0 },
		retrying = false,
		onretry,
		onopen,
		onadd,
	}: Props = $props();
</script>

<section aria-label="Item saved" class="mx-auto flex max-w-xl flex-col gap-md">
	<IndexCard title="Saved">
		{#snippet aside()}
			<Check size={16} class="text-ink-faded" aria-hidden="true" />
		{/snippet}
		<div class="flex flex-col gap-xs py-sm">
			<p class="font-record text-typed-entry text-ink">{saved.name}</p>
			<p class="text-label text-ink-faded">{saved.path}</p>
			{#if saved.assetId}
				<p class="font-record text-call-number-lg text-ink">{saved.assetId}</p>
			{/if}
		</div>
		{#if photos.failed > 0}
			<p
				role="alert"
				class="flex flex-wrap items-center gap-sm border-t border-ruled-line py-sm text-label text-late-red"
			>
				<span
					>{photos.failed} of {photos.total}
					{photos.total === 1 ? 'photo' : 'photos'} didn't upload</span
				>
				<span aria-hidden="true">·</span>
				<Button variant="line" size="sm" onclick={onretry} loading={retrying}>Retry</Button>
			</p>
		{/if}
		{#if saved.problems.length > 0}
			<div class="flex flex-col gap-xs border-t border-ruled-line py-sm">
				<ul class="flex flex-wrap gap-xs" aria-label="Hints">
					{#each saved.problems as problem (problem)}
						<li
							class="inline-flex min-h-9 items-center rounded-control border border-dashed border-ink-pencil px-md text-label font-semibold text-ink"
						>
							{problem === 'catch_all' && saved.catchAll
								? `${PROBLEM_LABELS[problem]}: ${saved.catchAll.name}`
								: PROBLEM_LABELS[problem]}
						</li>
					{/each}
				</ul>
				<p class="text-caption text-ink-faded">Fix later in Cleanup, or now from the item page</p>
			</div>
		{/if}
	</IndexCard>
	<div class="flex flex-wrap gap-sm">
		<Button variant="primary" onclick={onopen}>Open item</Button>
		<Button variant="line" onclick={onadd}>Add another</Button>
	</div>
</section>
