<script lang="ts">
	import { MapPin } from 'lucide-svelte';
	import { FOCUS_RING } from '../partStyles';
	import type { RecentPlace } from '$lib/locations/recentPlaces';

	/**
	 * A recent place as a place tab (DESIGN.md, Shortcut dividers): the parent in the small tab at
	 * the top left, the place's own name large in the card-stock body, the nested item count typed
	 * beneath.
	 */
	interface Props {
		place: RecentPlace;
		href: string;
	}

	let { place, href }: Props = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass resolved hrefs -->
<a {href} class="group flex flex-col rounded-card text-left font-interface text-ink {FOCUS_RING}">
	<span
		class="relative z-[1] -mb-px inline-flex h-6 max-w-full items-center gap-xs self-start rounded-divider-tab border border-b-0 border-card-edge bg-card-stock px-sm text-caption font-bold text-ink-faded"
	>
		<MapPin size={14} class="shrink-0" aria-hidden="true" />
		<span class="truncate">{place.parent ?? 'Room'}</span>
	</span>
	<span
		class="flex min-h-16 flex-1 flex-col justify-end gap-hairline rounded-card rounded-tl-none border border-card-edge bg-card-stock px-md py-entry-y text-section-tab font-bold leading-tight transition-colors group-hover:border-ink-pencil"
	>
		<span class="break-words">{place.name}</span>
		<span class="whitespace-nowrap font-record text-guide-word text-ink-faded">
			{place.itemCount === 1 ? '1 item' : `${place.itemCount} items`}
		</span>
	</span>
</a>
