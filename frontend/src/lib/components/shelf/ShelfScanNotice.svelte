<script lang="ts">
	/**
	 * Why the last scanned tag did not go on (Capture and Review): held by an item or by another
	 * tile or card, or refused. Names the tile or card it was scanned for, and can be dismissed.
	 */
	import { X } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { unprintedTagMessage } from '$lib/scan/rule';
	import type { ShelfScanNotice } from '$lib/shelf/scanDispatch.svelte';

	interface Props {
		notice: ShelfScanNotice;
		/** "Tile 8", "Card 2": what the scan was for. */
		place: string | null;
		onopen: (id: string, isLocation: boolean) => void;
		onmovetag: () => void;
		onmovehere: () => void;
		ondismiss: () => void;
	}
	let { notice, place, onopen, onmovetag, onmovehere, ondismiss }: Props = $props();

	const unprinted = $derived(
		notice.kind === 'refused' && notice.message === unprintedTagMessage(notice.assetId)
	);

	// The page may be scrolled down when the scanner reads: show it.
	let element = $state<HTMLElement | null>(null);
	$effect(() => {
		if (notice) element?.scrollIntoView?.({ block: 'nearest' });
	});
</script>

<div
	bind:this={element}
	class="flex items-start gap-xs rounded-card border border-late-red pl-gutter text-label text-late-red"
	role="alert"
>
	<div class="min-w-0 flex-1 break-words py-gutter">
		{#if place}<span class="font-semibold">{place}:</span>{/if}
		{#if notice.kind === 'held'}
			Already on <span class="font-semibold">{notice.holder.name}</span>
			<span class="mt-xs flex flex-wrap gap-sm">
				<Button
					variant="line"
					size="sm"
					onclick={() => onopen(notice.holder.id, notice.holder.isLocation)}
				>
					{notice.holder.isLocation ? 'Open that location' : 'Open that item'}
				</Button>
				<Button variant="line" size="sm" onclick={onmovetag}>Move tag here</Button>
			</span>
		{:else if notice.kind === 'heldInSession'}
			Already on {notice.place}
			{#if notice.canMove}
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={onmovehere}>Move here</Button>
				</span>
			{/if}
		{:else}
			{notice.message}
			{#if unprinted}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve() -->
				<a
					class="flex min-h-touch w-fit items-center text-brass-ink underline {FOCUS_RING}"
					href="{resolveNavHref('/settings')}#settings-printer">Settings → Printer</a
				>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
		{/if}
	</div>
	<button
		type="button"
		class="flex min-h-touch min-w-touch shrink-0 items-center justify-center text-ink-faded {FOCUS_RING}"
		aria-label="Dismiss"
		onclick={ondismiss}
	>
		<X size={18} aria-hidden="true" />
	</button>
</div>
