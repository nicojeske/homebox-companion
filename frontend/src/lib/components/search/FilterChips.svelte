<script lang="ts">
	/**
	 * Search's filter chips (spec #41, Search screen > Top): Tags, Location and State under the
	 * field. A set filter is one chip ("Tag: Tools ×", "In: Basement ×", "Lent out ×"): its words
	 * reopen the picker, the × removes it. Tags opens the tag picker in filter mode (Tags that
	 * exist, no Create row); with 2 or more picked an all / any switch follows the chips (default
	 * all). Location opens the location picker sheet (nested locations always included). State is
	 * one choice: Any, Lent out, Gone. All of it lives in the URL through `searchState.setFilters`.
	 */
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { Check, ChevronDown, MapPin, Tag as TagIcon, Truck, X } from 'lucide-svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { TagPicker } from '$lib/components/tag-picker';
	import type { StateFilter } from '$lib/api/search';
	import { searchState } from '$lib/search/searchState.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';

	const params = $derived(searchState.params);

	let tagsOpen = $state(false);
	let locationOpen = $state(false);
	let stateOpen = $state(false);

	onMount(() => {
		if (!tagStore.fetched) void tagStore.fetchTags().catch(() => undefined);
		if (locationStore.flatList.length === 0) void locationNavigator.loadTree();
	});

	/** The chosen Tags with names (the Tag list, else the names the results carry). */
	const chosenTags = $derived.by(() => {
		const fromHits = new SvelteMap<string, string>();
		for (const hit of searchState.hits) for (const t of hit.tags) fromHits.set(t.id, t.name);
		return params.tags.map((id) => ({
			id,
			name: tagStore.tagsById.get(id)?.name ?? fromHits.get(id) ?? 'a Tag',
		}));
	});

	const locationName = $derived.by(() => {
		if (!params.loc) return null;
		const known = locationStore.flatList.find((f) => f.location.id === params.loc);
		if (known) return known.location.name;
		for (const hit of searchState.hits) {
			const seg = hit.path.find((s) => s.id === params.loc);
			if (seg) return seg.name;
		}
		return 'a location';
	});

	const STATES: { value: StateFilter; label: string; hint: string }[] = [
		{ value: 'any', label: 'Any', hint: 'Every item' },
		{ value: 'lent', label: 'Lent out', hint: 'Overdue first' },
		{ value: 'gone', label: 'Gone', hint: 'Newest first' },
	];

	// On touch every chip and the All / Any switch are 44px tall (the touch floor), a chip's × and
	// each switch option 44px wide; the parts inside a 1px border reach the full 44px through
	// their hit area. A mouse gets the 36px chips DESIGN.md draws.
	const touch = $derived(device.isTouch);
	const unsetClass = $derived(`label-chip ${touch ? 'min-h-touch' : ''}`);
	const setClass = $derived(
		`inline-flex ${touch ? 'min-h-touch' : 'min-h-9'} items-stretch rounded-control border border-brass-ink bg-brass-wash font-interface text-section-tab font-bold text-ink`
	);
	const setBody = $derived(
		`relative inline-flex min-w-0 items-center gap-sm rounded-l-control pl-gutter pr-sm ${FOCUS_RING} ${touch ? TOUCH_HIT_AREA : ''}`
	);
	const setRemove = $derived(
		`relative inline-flex items-center rounded-r-control text-ink-faded hover:text-ink ${FOCUS_RING} ${TOUCH_HIT_AREA} ${
			touch ? 'min-w-touch justify-center' : 'pl-xs pr-sm'
		}`
	);
	const switchClass = $derived(
		`inline-flex ${touch ? 'min-h-touch' : 'min-h-9'} rounded-control border border-card-edge bg-oak-raised font-interface text-label font-bold`
	);
	const switchOption = $derived(
		`relative px-md first:rounded-l-control last:rounded-r-control ${FOCUS_RING} ${TOUCH_HIT_AREA} ${touch ? 'min-w-touch' : ''}`
	);
</script>

<div class="flex flex-wrap items-center gap-sm" role="group" aria-label="Filters">
	{#if params.tags.length > 0}
		<span class={setClass}>
			<button type="button" class={setBody} onclick={() => (tagsOpen = true)}>
				<TagIcon size={14} aria-hidden="true" class="shrink-0" />
				<span class="truncate"
					>Tag: {chosenTags
						.map((t) => t.name)
						.join(params.tagMode === 'any' ? ' or ' : ' + ')}</span
				>
			</button>
			<button
				type="button"
				class={setRemove}
				aria-label="Remove the Tag filter"
				onclick={() => searchState.setFilters({ tags: [], tagMode: 'all' })}
			>
				<X size={14} aria-hidden="true" />
			</button>
		</span>
		{#if params.tags.length >= 2}
			<div role="radiogroup" aria-label="Items with" class={switchClass}>
				{#each [['all', 'All'], ['any', 'Any']] as const as [mode, label] (mode)}
					<button
						type="button"
						role="radio"
						aria-checked={params.tagMode === mode}
						onclick={() => searchState.setFilters({ tagMode: mode })}
						class="{switchOption} {params.tagMode === mode
							? 'bg-brass-wash text-ink'
							: 'text-ink-faded hover:text-ink'}"
						title={mode === 'all'
							? 'Items carrying every picked Tag'
							: 'Items carrying any picked Tag'}
					>
						{label}
					</button>
				{/each}
			</div>
		{/if}
	{:else}
		<button type="button" class={unsetClass} onclick={() => (tagsOpen = true)}>
			<TagIcon size={14} aria-hidden="true" />
			Tags
			<ChevronDown size={14} aria-hidden="true" class="text-ink-faded" />
		</button>
	{/if}

	{#if params.loc}
		<span class={setClass}>
			<button type="button" class={setBody} onclick={() => (locationOpen = true)}>
				<MapPin size={14} aria-hidden="true" class="shrink-0" />
				<span class="truncate">In: {locationName}</span>
			</button>
			<button
				type="button"
				class={setRemove}
				aria-label="Remove the Location filter"
				onclick={() => searchState.setFilters({ loc: null })}
			>
				<X size={14} aria-hidden="true" />
			</button>
		</span>
	{:else}
		<button type="button" class={unsetClass} onclick={() => (locationOpen = true)}>
			<MapPin size={14} aria-hidden="true" />
			Location
			<ChevronDown size={14} aria-hidden="true" class="text-ink-faded" />
		</button>
	{/if}

	{#if params.state !== 'any'}
		<span class={setClass}>
			<button type="button" class={setBody} onclick={() => (stateOpen = true)}>
				<Truck size={14} aria-hidden="true" class="shrink-0" />
				<span>{params.state === 'lent' ? 'Lent out' : 'Gone'}</span>
			</button>
			<button
				type="button"
				class={setRemove}
				aria-label="Remove the State filter"
				onclick={() => searchState.setFilters({ state: 'any' })}
			>
				<X size={14} aria-hidden="true" />
			</button>
		</span>
	{:else}
		<button type="button" class={unsetClass} onclick={() => (stateOpen = true)}>
			<Truck size={14} aria-hidden="true" />
			State
			<ChevronDown size={14} aria-hidden="true" class="text-ink-faded" />
		</button>
	{/if}
</div>

<Sheet bind:open={tagsOpen} title="Tags">
	<TagPicker
		filter
		selected={chosenTags}
		onsave={(ids) => {
			tagsOpen = false;
			searchState.setFilters({
				tags: ids,
				tagMode: ids.length >= 2 ? params.tagMode : 'all',
			});
		}}
		oncancel={() => (tagsOpen = false)}
	/>
</Sheet>

<LocationPickerSheet
	bind:open={locationOpen}
	title="Location"
	fieldLabel="Show items in"
	taskLabel="Filtering"
	allowCreate={false}
	itemName=""
	currentId={null}
	onpick={async (id) => {
		searchState.setFilters({ loc: id });
		return true;
	}}
/>

<Sheet bind:open={stateOpen} title="State">
	<div role="radiogroup" aria-label="State" class="space-y-xs">
		{#each STATES as option (option.value)}
			<button
				type="button"
				role="radio"
				aria-checked={params.state === option.value}
				class="flex min-h-touch w-full items-center gap-sm rounded-control border px-md py-sm text-left {FOCUS_RING} {params.state ===
				option.value
					? 'border-brass-ink bg-brass-wash'
					: 'border-card-edge hover:bg-oak-raised'}"
				onclick={() => {
					stateOpen = false;
					searchState.setFilters({ state: option.value });
				}}
			>
				<span class="min-w-0 flex-1">
					<span class="block text-body font-bold">{option.label}</span>
					<span class="block text-label text-ink-faded">{option.hint}</span>
				</span>
				{#if params.state === option.value}<Check size={16} aria-hidden="true" />{/if}
			</button>
		{/each}
	</div>
</Sheet>
