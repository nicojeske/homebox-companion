<script lang="ts">
	/**
	 * One item in the grid: square photo, name, asset ID or "no tag", a mini stamp when lent or
	 * gone (a gone cell's text fades, never its photo), the sub-location when it is not directly
	 * here. The whole cell opens the item page.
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
	}

	let { item }: Props = $props();

	const stamp = $derived(miniStampFor(item.state));
	const gone = $derived(item.state.status === 'gone');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
<a
	href={resolveNavHref(`/items/${item.id}`)}
	class="relative flex min-w-0 flex-col gap-xs rounded-tag p-xs hover:bg-brass-wash {FOCUS_RING}"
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
		<span class="block truncate text-caption font-semibold">{item.name}</span>
		<span class="block truncate font-record text-caption text-ink-faded"
			>{tagLabel(item.assetId)}{item.subLocation ? ` · ${item.subLocation.name}` : ''}</span
		>
	</span>
</a>
