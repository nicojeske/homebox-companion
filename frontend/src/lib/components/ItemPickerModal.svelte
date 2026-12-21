<script lang="ts">
	/**
	 * Pick the container item (spec #41): a search field over the index, limited to the location
	 * (nested locations count). Empty query lists the location's items; typos are tolerated.
	 */
	import { Search, X } from 'lucide-svelte';
	import { onMount, onDestroy } from 'svelte';
	import { search } from '$lib/api/search';
	import { showToast } from '$lib/stores/ui.svelte';
	import { createLogger } from '$lib/utils/logger';
	import type { SearchHit } from '$lib/types';
	import Button from './Button.svelte';
	import DrawerList from './DrawerList.svelte';
	import ItemRow from './items/ItemRow.svelte';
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

	const SEARCH_DELAY_MS = 250;
	const LIST_LIMIT = 50;

	let isLoading = $state(true);
	let items = $state<SearchHit[]>([]);
	let searchQuery = $state('');

	let controller: AbortController | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function load(text: string) {
		controller?.abort();
		const mine = (controller = new AbortController());
		isLoading = true;
		try {
			const res = await search.query(
				{ q: text, location: locationId, limit: LIST_LIMIT },
				mine.signal
			);
			if (mine.signal.aborted) return;
			items = res.hits;
		} catch (error) {
			if (mine.signal.aborted) return;
			log.error('Failed to load items', error);
			showToast('Failed to load items', 'error');
			items = [];
		} finally {
			if (!mine.signal.aborted) isLoading = false;
		}
	}

	function onInput() {
		clearTimeout(timer);
		timer = setTimeout(() => void load(searchQuery.trim()), SEARCH_DELAY_MS);
	}

	onMount(() => {
		log.debug('Loading items for location:', locationId);
		void load('');
	});

	onDestroy(() => {
		clearTimeout(timer);
		controller?.abort();
	});

	function selectItem(item: SearchHit) {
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
				oninput={onInput}
				aria-label="Search items"
				class="input-with-icon"
			/>
		</div>
	</div>

	<!-- Items list -->
	<div class="max-h-64 overflow-y-auto">
		{#if isLoading}
			<div class="flex items-center justify-center py-12">
				<Loader size="lg" />
			</div>
		{:else if items.length === 0}
			<div class="py-isolate text-center text-ink-faded">
				{#if searchQuery.trim()}
					<p>No items found for "{searchQuery.trim()}"</p>
				{:else}
					<p>No items in this location</p>
					<p class="mt-sm text-label">Add some items first</p>
				{/if}
			</div>
		{:else}
			<DrawerList ariaLabel="Items in this location">
				{#each items as item (item.id)}
					<ItemRow {item} selected={currentItemId === item.id} onclick={() => selectItem(item)} />
				{/each}
			</DrawerList>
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
