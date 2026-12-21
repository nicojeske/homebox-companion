<script lang="ts">
	/**
	 * One item in the grid: square photo, name, asset ID or "no tag", a mini stamp when lent or
	 * gone (a gone cell's text fades, never its photo), the sub-location when it is not directly
	 * here. The whole cell opens the item page, or the detail pane when `onopen` is given.
	 */
	import Stamp from '$lib/components/Stamp.svelte';
	import { miniStampFor } from '$lib/components/items/itemRow';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { LocationPageItem } from '$lib/api/locations';
	import { tagLabel } from '$lib/locations/page';
	import PlacePhoto from './PlacePhoto.svelte';

	interface Props {
		item: LocationPageItem;
		/** Open the item in the detail pane (wide screens); without it the cell is a plain link. */
		onopen?: (id: string) => void;
		/** This cell's item is the one open in the detail pane. */
		open?: boolean;
	}

	let { item, onopen, open = false }: Props = $props();

	function onclick(e: MouseEvent): void {
		if (!onopen || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		onopen(item.id);
	}

	const stamp = $derived(miniStampFor(item.state));
	const gone = $derived(item.state.status === 'gone');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
<a
	href={resolveNavHref(`/items/${item.id}`)}
	{onclick}
	aria-current={open ? 'true' : undefined}
	class="relative flex min-w-0 flex-col gap-xs rounded-tag p-xs hover:bg-brass-wash {FOCUS_RING} {open
		? 'bg-brass-wash'
		: ''}"
>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<span class="relative block">
		<PlacePhoto itemId={item.id} imageId={item.imageId} />
		{#if stamp}
			<span class="absolute right-xs top-xs"
				><Stamp mini status={stamp.status} label={stamp.label} /></span
			>
		{/if}
	</span>
	<span class="min-w-0 {gone ? 'text-ink-pencil' : 'text-ink'}">
		<span class="block truncate font-record text-caption font-semibold">{item.name}</span>
		<span class="block truncate font-record text-caption text-ink-faded"
			>{tagLabel(item.assetId)}</span
		>
		{#if item.subLocation}
			<span class="block break-words text-caption text-ink-faded">{item.subLocation.name}</span>
		{/if}
	</span>
</a>
