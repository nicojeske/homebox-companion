<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { BulkPrintTagsService } from '$lib/workflows/bulkPrintTags.svelte';

	/**
	 * Print n's progress, refusal and failure on the sticking list itself (spec #46, #179): no
	 * sheet, the numbers show large on the cards. A failure offers Resume and Stop here as the bulk
	 * runner does; a finished run is toasted by Review with Reprint last.
	 */
	let { service }: { service: BulkPrintTagsService } = $props();
	const run = $derived(service.run);
	const total = $derived(run?.pairs?.length ?? 0);
</script>

{#if service.refusal}
	<div class="space-y-xs text-center text-caption" role="alert">
		<p class="text-late-red">{service.refusal.message}</p>
		{#if service.refusal.settingsLink}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
			<a
				href="{resolveNavHref('/settings')}#settings-printer"
				class="font-semibold text-brass-ink hover:underline"
				onclick={() => service.close()}>Open Settings → Printer</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
		<div>
			{#if service.refusal.retry}
				<Button variant="text" size="sm" onclick={() => service.retryLoad()}>Retry</Button>
			{:else if service.refusal.ready}
				<Button variant="text" size="sm" onclick={() => void service.printNow()}>Print tags</Button>
			{/if}
			<Button variant="text" size="sm" onclick={() => service.close()}>Close</Button>
		</div>
	</div>
{:else if run?.phase === 'printing'}
	<p class="text-center text-caption text-ink-faded" role="status">
		{run.pairs ? `${run.printed} of ${total} rows printed` : 'Reserving numbers…'}
	</p>
{:else if run?.phase === 'failed'}
	<div class="space-y-xs text-center" role="alert">
		<p class="text-caption font-bold">{run.printed} of {total} rows printed.</p>
		<p class="text-caption text-late-red">{run.error}</p>
		<div class="flex gap-sm">
			{#if service.canResume}
				<Button variant="primary" size="sm" full onclick={() => void service.resume()}
					>Resume</Button
				>
				<Button variant="line" size="sm" full onclick={() => service.stopHere()}>Stop here</Button>
			{:else}
				<Button variant="line" size="sm" full onclick={() => service.close()}>Close</Button>
			{/if}
		</div>
	</div>
{/if}
