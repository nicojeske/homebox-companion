<script lang="ts">
	/**
	 * The missing Asset ID ceiling (ADR 0002), said where Add item and Scan a shelf print or submit
	 * (#213 G8): without it Homebox's automatic number can be one that is on the tag sheet. It only
	 * warns. Showing it loads the printer settings, which check the ceiling.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { TriangleAlert } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';

	let { class: klass = '' }: { class?: string } = $props();

	onMount(() => void printerSettings.ensureLoaded());
</script>

{#if printerSettings.state?.ceiling_warning}
	<p class="flex items-center gap-sm text-caption text-late-red {klass}" role="status">
		<TriangleAlert size={16} class="shrink-0" aria-hidden="true" />
		<span>
			Untagged items can take a number that is on your tag sheet.
			<a
				href="{resolve('/settings')}#settings-printer"
				class="inline-flex min-h-touch items-center rounded-tag text-brass-ink underline {FOCUS_RING}"
				>Settings → Printer</a
			>
		</span>
	</p>
{/if}
