<script lang="ts">
	/**
	 * Compact warning icon with tooltip for the Summary page.
	 *
	 * Displays a warning icon next to items that may be duplicates.
	 * Hovering or focusing the icon shows tooltip with duplicate details.
	 */
	import type { DuplicateMatch } from '$lib/types';
	import WarningTriangleIcon from './icons/WarningTriangleIcon.svelte';

	interface Props {
		match: DuplicateMatch;
	}

	let { match }: Props = $props();
	let showTooltip = $state(false);
</script>

<div class="relative">
	<!-- Warning icon button -->
	<button
		type="button"
		class="relative text-ink-faded transition-colors after:absolute after:-inset-3 after:content-[''] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
		onmouseenter={() => (showTooltip = true)}
		onmouseleave={() => (showTooltip = false)}
		onfocus={() => (showTooltip = true)}
		onblur={() => (showTooltip = false)}
		aria-label="Possible duplicate item"
	>
		<WarningTriangleIcon class="h-5 w-5" />
	</button>

	<!-- Tooltip -->
	{#if showTooltip}
		<div class="absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2">
			<div
				class="rounded-card border border-card-edge bg-card-stock p-md font-interface text-label shadow-card-lift"
			>
				<p class="mb-xs font-bold text-ink">Possible Duplicate</p>
				<p class="text-ink-faded">
					Serial "<span class="font-record font-bold text-ink">{match.serial_number}</span>" already
					exists on:
				</p>
				<p class="mt-xs font-medium text-ink">
					"{match.item_name}"
					{#if match.location_name}
						<span class="font-normal text-ink-faded">in {match.location_name}</span>
					{/if}
				</p>
			</div>
			<!-- Tooltip arrow -->
			<div
				class="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-card-edge bg-card-stock"
			></div>
		</div>
	{/if}
</div>
