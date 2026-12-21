<script lang="ts">
	/**
	 * The phone header: the screen title (Headline) on the left, then the BLE pill (touch only)
	 * and the small + Add button (spec #42), which opens Quick-add and is left out on it.
	 */
	import { Plus } from 'lucide-svelte';
	import { matchesRoute, NAV_DESTINATIONS, resolveNavHref } from '$lib/navigation/config';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import BleScannerPill from './BleScannerPill.svelte';

	let { title, path = '' }: { title: string; path?: string } = $props();

	const add = NAV_DESTINATIONS.add;
	const onAdd = $derived(matchesRoute(add.activeRoutes, path));
</script>

<header
	class="fixed inset-x-0 top-0 z-40 border-b border-card-edge bg-oak"
	style="view-transition-name: header;"
>
	<div class="pt-safe">
		<div class="mx-auto flex h-14 max-w-xl items-center gap-sm px-lg">
			<h1 class="min-w-0 flex-1 truncate font-interface text-headline text-ink">{title}</h1>
			<BleScannerPill />
			{#if !onAdd}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
				<a
					href={resolveNavHref('/add')}
					class="inline-flex min-h-9 shrink-0 items-center gap-xs rounded-control bg-brass-fill px-md font-interface text-body font-bold text-on-brass {FOCUS_RING}"
				>
					<Plus size={16} strokeWidth={2.5} aria-hidden="true" />
					Add
				</a>
			{/if}
		</div>
	</div>
</header>
