<script lang="ts">
	/**
	 * The bulk Print tags sheet (spec #44, Selection), mounted once in the layout. One sheet, four
	 * moments: a refusal (too many items, or no Next tag number with a link to Settings → Printer),
	 * progress while rows print, a failure with Resume and Stop here, and the Sticking list: one
	 * row per printed tag with its photo, name and number large (catalogue mono), in print order,
	 * a spare partner as "spare". It stays open until closed. There is no Undo.
	 */
	import { afterNavigate } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { bulkPrintTags, type BulkPrintTagsService } from '$lib/workflows/bulkPrintTags.svelte';
	import { formatAssetId } from '$lib/utils/assetId';

	let { service = bulkPrintTags }: { service?: BulkPrintTagsService } = $props();

	// The list is for the screen it was printed on: going elsewhere closes it (never mid-print:
	// `close()` refuses while rows print).
	afterNavigate(() => {
		if (service.open) service.close();
	});

	const run = $derived(service.run);
	const total = $derived(run?.pairs?.length ?? 0);
	const title = $derived(
		service.refusal
			? 'Print tags'
			: run?.phase === 'failed'
				? 'Printing stopped'
				: run?.phase === 'printing'
					? 'Printing tags'
					: 'Sticking list'
	);
</script>

<Sheet bind:open={() => service.open, () => {}} {title} onclose={() => service.close()}>
	{#if service.refusal}
		<div class="space-y-lg">
			<p class="text-body">{service.refusal.message}</p>
			{#if service.refusal.settingsLink}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
				<a
					href="{resolveNavHref('/settings')}#settings-printer"
					class="block text-body font-semibold text-brass-ink hover:underline"
					onclick={() => service.close()}>Open Settings → Printer</a
				>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
			{#if service.refusal.retry}
				<Button full onclick={() => service.retryLoad()}>Retry</Button>
			{:else if service.refusal.ready}
				<Button full onclick={() => void service.printNow()}>Print tags</Button>
			{/if}
			<Button full variant="line" onclick={() => service.close()}>Close</Button>
		</div>
	{:else if run}
		<div class="space-y-lg" aria-live="polite">
			{#if run.phase === 'printing'}
				<p class="text-label text-ink-faded">
					{run.pairs ? `${run.printed} of ${total} rows printed` : 'Reserving numbers…'}
				</p>
			{:else if run.phase === 'failed'}
				<p class="text-body font-bold">
					{run.printed} of {total} rows printed.
				</p>
				<p class="text-label text-late-red">{run.error}</p>
				<div class="flex flex-col gap-md">
					{#if service.canResume}
						<Button full onclick={() => void service.resume()}>Resume</Button>
						<Button full variant="line" onclick={() => service.stopHere()}>Stop here</Button>
					{:else}
						<Button full onclick={() => service.close()}>Close</Button>
					{/if}
				</div>
			{/if}

			{#if service.stickingList.length > 0}
				<ul class="divide-y divide-card-edge rounded-control border border-card-edge">
					{#each service.stickingList as entry (entry.number)}
						<li class="flex items-center gap-md px-md py-sm">
							{#if !entry.spare}
								<ItemPhoto
									src={entry.itemId ? thumbnailUrl(entry.itemId, entry.photoId) : null}
									alt=""
									size="entry"
								/>
							{/if}
							<span
								class="min-w-0 flex-1 truncate text-body {entry.spare
									? 'text-ink-faded'
									: 'font-bold'}">{entry.name}</span
							>
							<span class="font-record text-call-number-lg text-ink"
								>{formatAssetId(entry.number)}</span
							>
						</li>
						{#if entry.writeError}
							<li class="px-md py-sm text-label text-late-red">
								Printed, but not saved to {entry.name}: {entry.writeError}
							</li>
						{/if}
					{/each}
				</ul>
			{/if}

			{#if run.phase === 'done' || run.phase === 'stopped'}
				<div class="flex flex-col gap-md">
					<Button full variant="line" onclick={() => void service.reprintLast()}
						>Reprint last</Button
					>
					<Button full onclick={() => service.close()}>Done</Button>
				</div>
			{/if}
		</div>
	{/if}
</Sheet>
