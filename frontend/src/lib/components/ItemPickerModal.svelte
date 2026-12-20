<script lang="ts">
	import { Search, Check, X } from 'lucide-svelte';
	import { onMount, onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import { showToast } from '$lib/stores/ui.svelte';
	import { createLogger } from '$lib/utils/logger';
	import type { ItemSummary } from '$lib/types';
	import Button from './Button.svelte';
	import ItemPhoto from './ItemPhoto.svelte';
	import Loader from './Loader.svelte';
	import Modal from './Modal.svelte';

	const log = createLogger({ prefix: 'ItemPicker' });

	interface Props {
		locationId: string;
		currentItemId?: string | null;
		onSelect: (id: string, name: string) => void;
		onClose: () => void;
	}

	let { locationId, currentItemId = null, onSelect, onClose }: Props = $props();

	let isLoading = $state(true);
	let items = $state<ItemSummary[]>([]);
	// Track user's selection - starts with current parent, user can change independently
	// We intentionally capture the initial prop value here; the effect below syncs on prop changes
	// eslint-disable-next-line svelte/prefer-writable-derived -- Local state synced from prop, modifiable by user
	let selectedItemId = $state<string | null | undefined>(undefined);
	let searchQuery = $state('');
	// Store fetched thumbnail results with their revoke functions (itemId -> BlobUrlResult)
	let thumbnailResults = new SvelteMap<string, BlobUrlResult>();

	// Sync selectedItemId when currentItemId prop changes (including initial mount)
	$effect(() => {
		// This effect ensures we track prop changes while allowing local modification
		selectedItemId = currentItemId;
	});

	// Helper to get thumbnail URL for an item
	function getThumbnailUrl(item: ItemSummary): string | null {
		return thumbnailResults.get(item.id)?.url ?? null;
	}

	// Filtered items based on search
	let filteredItems = $derived(
		searchQuery.trim() === ''
			? items
			: items.filter((item) => item.name.toLowerCase().includes(searchQuery.toLowerCase()))
	);

	onMount(async () => {
		log.debug('Loading items for location:', locationId);
		await loadItems();
	});

	// Clean up blob URLs when component is destroyed
	onDestroy(() => {
		for (const result of thumbnailResults.values()) {
			result.revoke();
		}
	});

	async function loadItems() {
		isLoading = true;
		try {
			items = await itemsApi.list(locationId);
			log.debug(`Loaded ${items.length} items`);
			// Fetch thumbnails for items that have them
			await loadThumbnails(items);
		} catch (error) {
			log.error('Failed to load items', error);
			showToast('Failed to load items', 'error');
			items = [];
		} finally {
			isLoading = false;
		}
	}

	async function loadThumbnails(itemsList: ItemSummary[]) {
		const itemsWithThumbnails = itemsList.filter((item) => item.thumbnailId);
		if (itemsWithThumbnails.length === 0) return;

		log.debug(`Fetching ${itemsWithThumbnails.length} thumbnails`);

		// Fetch all thumbnails in parallel, catching errors individually
		const results = await Promise.all(
			itemsWithThumbnails.map(async (item) => {
				try {
					const result = await itemsApi.getThumbnail(item.id, item.thumbnailId!, { width: 256 });
					return { itemId: item.id, result };
				} catch (error) {
					// Ignore aborted requests silently
					if (error instanceof Error && error.name === 'AbortError') {
						return { itemId: item.id, result: null };
					}
					// Log other errors but continue - missing thumbnails are not critical
					log.debug(`Failed to load thumbnail for item ${item.id}:`, error);
					return { itemId: item.id, result: null };
				}
			})
		);

		// Store successful results (with their revoke functions for cleanup)
		const newResults = new SvelteMap(thumbnailResults);
		for (const { itemId, result } of results) {
			if (result) {
				// Revoke any existing URL for this item before replacing
				const existing = newResults.get(itemId);
				if (existing) {
					existing.revoke();
				}
				newResults.set(itemId, result);
			}
		}
		thumbnailResults = newResults;
		log.debug(`Loaded ${newResults.size} thumbnails`);
	}

	function selectItem(item: ItemSummary) {
		selectedItemId = item.id;
		onSelect(item.id, item.name);
		onClose();
	}

	function clearSelection() {
		onSelect('', '');
		onClose();
	}
</script>

<Modal open={true} title="Select Container Item" onclose={onClose}>
	<!-- Search -->
	<div class="mb-lg">
		<div class="relative">
			<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-md">
				<Search class="text-ink-faded" size={20} />
			</div>
			<input
				type="text"
				placeholder="Search items..."
				bind:value={searchQuery}
				class="input-with-icon"
			/>
		</div>
	</div>

	<!-- Items list -->
	<div class="max-h-64 space-y-sm overflow-y-auto">
		{#if isLoading}
			<div class="flex items-center justify-center py-12">
				<Loader size="lg" />
			</div>
		{:else if filteredItems.length === 0}
			<div class="py-isolate text-center text-ink-faded">
				{#if searchQuery}
					<p>No items found for "{searchQuery}"</p>
				{:else}
					<p>No items in this location</p>
					<p class="mt-sm text-label">Add some items first</p>
				{/if}
			</div>
		{:else}
			{#each filteredItems as item (item.id)}
				{@const thumbnailUrl = getThumbnailUrl(item)}
				<button
					type="button"
					class="selectable-item {selectedItemId === item.id ? 'selectable-item-selected' : ''}"
					onclick={() => selectItem(item)}
				>
					<!-- Thumbnail -->
					<ItemPhoto src={thumbnailUrl} alt="" size="entry" />

					<div class="min-w-0 flex-1">
						<p class="truncate font-record text-typed-entry text-ink">
							{item.name}
						</p>
						<p class="text-label text-ink-faded">
							Quantity: {item.quantity}
						</p>
					</div>

					{#if selectedItemId === item.id}
						<Check class="shrink-0 text-ink" size={20} />
					{/if}
				</button>
			{/each}
		{/if}
	</div>

	{#snippet footer()}
		{#if currentItemId}
			<Button variant="line" onclick={clearSelection}>
				<X size={20} />
				<span>Clear Selection</span>
			</Button>
		{/if}
		<Button variant="text" onclick={onClose}>
			<span>Cancel</span>
		</Button>
	{/snippet}
</Modal>
