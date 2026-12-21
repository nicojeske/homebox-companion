<script lang="ts">
	/**
	 * One Room as an index card on the Locations screen (spec #43): the head line (name opening its
	 * page, typed count line), a strip of up to four photos from inside with "n directly here", and
	 * the outline of its sub-locations as ruled rows with a typed run of links under each row for
	 * everything deeper. While filtering, only matches and their ancestors show (matches on the
	 * brass wash) and the photo strip is hidden.
	 */
	import IndexCard from '$lib/components/IndexCard.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import CatchAllMark from './CatchAllMark.svelte';
	import NewPlace from './NewPlace.svelte';
	import PlaceLink from './PlaceLink.svelte';
	import { countLine, type RoomView } from '$lib/locations/overview';

	interface Props {
		view: RoomView;
		/** A sub-location was created inside this Room: the screen re-reads. */
		oncreated?: () => void | Promise<void>;
	}

	let { view, oncreated }: Props = $props();

	const room = $derived(view.room);
	const hitClass = (hit: boolean) => (hit ? 'rounded-tag bg-brass-wash px-hairline' : '');
	const showStrip = $derived(!view.filtering && (room.photos.length > 0 || room.directCount > 0));
</script>

<IndexCard>
	{#snippet head()}
		<PlaceLink
			id={room.id}
			class="min-w-0 truncate font-record text-card-name text-ink {hitClass(view.roomHit)}"
		>
			{room.name}
		</PlaceLink>
		{#if room.catchAll}<CatchAllMark />{/if}
		<span class="shrink-0 text-label text-ink-faded">{countLine(room)}</span>
	{/snippet}

	{#if showStrip}
		<div class="flex items-center gap-sm pt-xs">
			{#each room.photos as photo (photo.imageId)}
				<ItemPhoto size="strip" src={thumbnailUrl(photo.itemId, photo.imageId)} />
			{/each}
			{#if room.directCount > 0}
				<span class="text-caption text-ink-pencil">{room.directCount} directly here</span>
			{/if}
		</div>
	{/if}

	{#if view.rows.length > 0}
		<ul class="divide-y divide-ruled-line">
			{#each view.rows as row (row.node.id)}
				<li class="py-xs">
					<div class="flex min-h-touch items-center justify-between gap-md">
						<PlaceLink
							id={row.node.id}
							class="min-w-0 truncate font-record text-typed-entry text-ink {hitClass(row.hit)}"
						>
							{row.node.name}
						</PlaceLink>
						<span class="flex shrink-0 items-center gap-sm">
							{#if row.node.catchAll}<CatchAllMark />{/if}
							{#if row.node.itemCount > 0}
								<span class="text-label text-ink-faded">{row.node.itemCount}</span>
							{:else}
								<span class="text-caption text-ink-pencil">empty</span>
							{/if}
						</span>
					</div>
					{#if row.deeper.length > 0}
						<p class="flex flex-wrap items-baseline gap-x-sm pb-xs text-label text-ink">
							{#each row.deeper as link, i (link.node.id)}
								{#if i > 0}<span class="text-ink-pencil" aria-hidden="true">·</span>{/if}
								{#if link.deeper}<span class="text-ink-pencil" aria-hidden="true">›</span>{/if}
								<span>
									<PlaceLink
										id={link.node.id}
										class="font-record underline underline-offset-2 {hitClass(link.hit)}"
									>
										{link.node.name}
									</PlaceLink>
									<span class="text-ink-pencil"
										>{link.node.itemCount > 0 ? link.node.itemCount : 'empty'}</span
									>
								</span>
							{/each}
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	{:else if !view.filtering}
		<p class="py-sm text-label text-ink-faded">No sub-locations.</p>
	{/if}

	{#if !view.filtering}
		<NewPlace label="+ New inside {room.name}" parentId={room.id} {oncreated} class="mt-sm" />
	{/if}
</IndexCard>
