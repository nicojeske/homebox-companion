<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronRight } from 'lucide-svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import ReplacePill from './ReplacePill.svelte';
	import { isAutoCallNumber } from '$lib/components/callNumber';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { itemRow } from '$lib/utils/itemRows';
	import type { ItemDetail } from '$lib/types';
	import EditPencil from './EditPencil.svelte';
	import ItemPhotos from './ItemPhotos.svelte';
	import RowEditor from './RowEditor.svelte';

	/**
	 * The item card at the top of the item page (spec #40, Item card; DESIGN.md, Full card): the
	 * call number in the head line, the typed name (tap to edit it inline), the full location path
	 * with each segment opening Browse filtered to that place, the primary photo as the square crop
	 * and the photo strip below. An image dropped on the card is added to the item's photos.
	 * `stamp` is the status stamp slot, anchored bottom right (`<Stamp ... anchored />`).
	 */
	interface Props {
		item: ItemDetail;
		/** The primary photo's URL; null shows the stand-in tile. */
		photoUrl: string | null;
		stamp?: Snippet;
	}

	let { item, photoUrl, stamp }: Props = $props();

	let photos = $state<ItemPhotos | null>(null);

	/** The card photo opens the viewer on the primary photo; with none it adds one. */
	function openPhotos(): void {
		if (item.attachments.length > 0)
			photos?.openViewer(item.attachments.find((a) => a.primary)?.id);
		else photos?.addPhoto();
	}

	// Drop an image on the card (mouse): files only; `dragDepth` keeps the outline steady while
	// the pointer crosses the card's children.
	let dragDepth = $state(0);
	const dropping = $derived(dragDepth > 0);

	function carriesFiles(event: DragEvent): boolean {
		return Array.from(event.dataTransfer?.types ?? []).includes('Files');
	}

	function handleDragEnter(event: DragEvent): void {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dragDepth += 1;
	}

	function handleDragOver(event: DragEvent): void {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	}

	function handleDragLeave(event: DragEvent): void {
		if (carriesFiles(event)) dragDepth = Math.max(0, dragDepth - 1);
	}

	function handleDrop(event: DragEvent): void {
		dragDepth = 0;
		const files = Array.from(event.dataTransfer?.files ?? []);
		if (files.length === 0) return;
		event.preventDefault();
		void itemDetailWorkflow.addPhotos(files);
	}

	const nameRow = $derived(itemRow(item, 'name'));
	const editingName = $derived(itemDetailWorkflow.openRowKey === 'name');

	/** The path to the item; an item without a path falls back to its parent. */
	const path = $derived(item.path.length > 0 ? item.path : item.parent ? [item.parent] : []);

	/**
	 * A path can end in container items, which have no location page. Locations come first, so
	 * when the parent is a location every segment is one; when it is a container, only the
	 * segments the location tree knows are (the tree loads once if it has not yet).
	 */
	const containerParent = $derived(item.parent?.isLocation === false);
	$effect(() => {
		if (containerParent && locationStore.flatList.length === 0) void locationNavigator.loadTree();
	});
	function hasPage(id: string): boolean {
		return !containerParent || locationStore.flatList.some((f) => f.location.id === id);
	}
</script>

{#snippet head()}
	{#if item.assetId}
		<span
			class="font-record text-call-number-lg {isAutoCallNumber(item.assetId)
				? 'font-normal text-ink-pencil'
				: 'text-ink'}">{item.assetId}</span
		>
	{:else}
		<span></span>
	{/if}
{/snippet}

<!-- The drop zone for photos: the whole card -->
<div
	role="group"
	aria-label="Item card"
	class="relative rounded-card {dropping
		? 'outline-dashed outline-2 outline-offset-2 outline-brass-ink'
		: ''}"
	ondragenter={handleDragEnter}
	ondragover={handleDragOver}
	ondragleave={handleDragLeave}
	ondrop={handleDrop}
>
	<IndexCard {head} rod>
		<div class="mt-sm flex items-start justify-between gap-md">
			<div class="min-w-0 flex-1">
				{#if editingName && nameRow}
					<RowEditor
						row={nameRow}
						error={itemDetailWorkflow.rowError}
						saving={itemDetailWorkflow.rowSaving}
						inputClass="text-card-name"
						onsave={(value) => void itemDetailWorkflow.saveRow('name', value)}
						oncancel={() => itemDetailWorkflow.closeRow()}
					/>
				{:else}
					<h1 class="font-record text-card-name text-ink">
						<button
							type="button"
							class="group relative rounded-tag text-left {FOCUS_RING} {TOUCH_HIT_AREA}"
							onclick={() => itemDetailWorkflow.openRow('name')}
							aria-label="Edit name: {item.name}"
						>
							{item.name}
							<EditPencil class="ml-xs inline align-baseline" />
						</button>
					</h1>
					{#if !itemDetailWorkflow.fillInBlock && itemDetailWorkflow.fillReplacements.name !== undefined}
						<div class="mt-xs">
							<ReplacePill
								label="Name"
								oldValue={item.name}
								value={itemDetailWorkflow.fillReplacements.name}
								busy={itemDetailWorkflow.rowSaving}
								onuse={() => void itemDetailWorkflow.useReplacement('name')}
								ondismiss={() => itemDetailWorkflow.dismissReplacement('name')}
							/>
						</div>
					{/if}
				{/if}
				<nav
					aria-label="Location"
					class="mt-xs flex flex-wrap items-center gap-hairline text-label text-ink-faded"
				>
					{#each path as place, index (place.id)}
						{#if index > 0}<ChevronRight
								size={13}
								class="text-ink-pencil"
								aria-hidden="true"
							/>{/if}
						{#if hasPage(place.id)}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
							<a
								href={resolveNavHref(`/locations/${encodeURIComponent(place.id)}`)}
								class="relative rounded-tag py-xs underline-offset-2 hover:text-ink hover:underline {FOCUS_RING} {TOUCH_HIT_AREA}"
								>{place.name}</a
							>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{:else}
							<span>{place.name}</span>
						{/if}
					{:else}
						<span>No location</span>
					{/each}
				</nav>
			</div>
			<ItemPhoto
				src={photoUrl}
				alt={item.name}
				size="card"
				onclick={openPhotos}
				label={item.attachments.length > 0 ? 'Open the primary photo' : 'Add a photo'}
			/>
		</div>
		<ItemPhotos bind:this={photos} {item} />
		{#if stamp}
			<!-- keeps the anchored stamp clear of the name and path above it -->
			<div class="h-isolate" aria-hidden="true"></div>
			{@render stamp()}
		{/if}
	</IndexCard>
	{#if dropping}
		<p
			class="pointer-events-none absolute inset-x-0 bottom-lg mx-auto w-fit rounded-control bg-brass-fill px-md py-xs text-label font-semibold text-on-brass shadow-toast-lift"
		>
			Drop to add the photo
		</p>
	{/if}
</div>
