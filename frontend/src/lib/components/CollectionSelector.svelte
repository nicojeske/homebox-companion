<script lang="ts">
	import { ChevronDown, Layers } from 'lucide-svelte';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { clearTagsCache, fetchTags } from '$lib/stores/tags.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { forgetMoves } from '$lib/workflows/moveVisit.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { showToast } from '$lib/stores/ui.svelte';

	let open = $state(false);
	let dropdownRef = $state<HTMLDivElement | null>(null);

	// Close dropdown when clicking outside
	function handleClickOutside(event: MouseEvent) {
		if (dropdownRef && !dropdownRef.contains(event.target as Node)) {
			open = false;
		}
	}

	// Handle keyboard navigation
	function handleKeydown(event: KeyboardEvent) {
		if (!open) return;

		if (event.key === 'Escape') {
			open = false;
			// Return focus to trigger button
			dropdownRef?.querySelector('button')?.focus();
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const options = dropdownRef?.querySelectorAll<HTMLButtonElement>('[role="option"]');
			if (!options?.length) return;
			const currentIndex = Array.from(options).findIndex((el) => el === document.activeElement);
			const nextIndex =
				event.key === 'ArrowDown'
					? Math.min(currentIndex + 1, options.length - 1)
					: Math.max(currentIndex - 1, 0);
			options[nextIndex]?.focus();
		}
	}

	async function handleSelect(groupId: string) {
		open = false;
		const changed = collectionStore.selectGroup(groupId);
		if (changed) {
			// Clear dependent state and re-fetch for the new collection
			locationStore.clear();
			clearTagsCache();
			void shelfSession.discard();
			void forgetMoves();
			// Reload data for the new collection
			try {
				await Promise.all([locationNavigator.loadTree(), fetchTags(true)]);
			} catch {
				showToast('Failed to load collection data. Please try again.', 'error');
			}
		}
	}
</script>

<svelte:window onclick={handleClickOutside} />

{#if collectionStore.hasMultiple}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="relative" bind:this={dropdownRef} onkeydown={handleKeydown}>
		<button
			type="button"
			onclick={() => (open = !open)}
			class="flex min-h-touch items-center gap-sm rounded-control border border-card-edge bg-card-stock px-md py-xs text-body text-ink"
			aria-haspopup="listbox"
			aria-expanded={open}
			id="collection-selector"
		>
			<Layers size={14} class="text-ink-faded" />
			<span class="max-w-32 truncate">{collectionStore.selectedGroup?.name ?? 'Select'}</span>
			<ChevronDown size={14} class="transition-transform {open ? 'rotate-180' : ''}" />
		</button>

		{#if open}
			<div
				class="absolute left-0 top-full z-50 mt-xs min-w-48 rounded-card border border-card-edge bg-card-stock py-xs shadow-card-lift"
				role="listbox"
				aria-labelledby="collection-selector"
			>
				{#each collectionStore.groups as group (group.id)}
					{@const isSelected = group.id === collectionStore.selectedId}
					<button
						type="button"
						role="option"
						aria-selected={isSelected}
						class="flex min-h-touch w-full items-center gap-sm px-md py-sm text-left text-body transition-colors
							{isSelected ? 'bg-brass-wash text-ink' : 'text-ink hover:bg-tab-ledge'}"
						onclick={() => handleSelect(group.id)}
					>
						<Layers size={14} class="text-ink-faded" />
						<span class="truncate">{group.name}</span>
						{#if isSelected}
							<span class="ml-auto text-ink">✓</span>
						{/if}
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/if}
