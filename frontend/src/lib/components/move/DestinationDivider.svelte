<script lang="ts">
	import { Pencil } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { MoveDestination } from '$lib/move/destinationText';

	/**
	 * The Move task's Destination divider (DESIGN.md, Move task): a tab saying what a scan does on
	 * a body with a 2px border of the same colour. A location is brass ("Scanned items go to"),
	 * Lend to is Due Blue and Gone is Withdrawn Grey, each with its own sentence, so neither reads
	 * as a place (#213 M11). The path is typed at 22px on up to two lines; a 12px Pencil hint says
	 * how to switch. Tapping it opens the picker.
	 */
	interface Props {
		/** The Destination's title ("Home › Garage", "Lend to Jonas"), or '' while there is none. */
		path: string;
		/** The line under a Lend to or Gone title ("since today · items keep their place"). */
		detail?: string | null;
		kind?: MoveDestination['kind'] | null;
		onclick: () => void;
	}

	let { path, detail = null, kind = null, onclick }: Props = $props();

	const LOOKS = {
		location: {
			says: 'Scanned items go to',
			tab: 'bg-brass-fill text-on-brass',
			body: 'border-brass-fill bg-brass-wash',
		},
		lend: {
			says: 'Scanned items are lent out',
			tab: 'bg-due-blue text-oak',
			body: 'border-due-blue bg-card-stock',
		},
		gone: {
			says: 'Scanned items are marked Gone',
			tab: 'bg-withdrawn-grey text-oak',
			body: 'border-withdrawn-grey bg-card-stock',
		},
	};
	const look = $derived(LOOKS[kind ?? 'location']);
</script>

<div class="flex flex-col" data-testid="destination-divider">
	<span
		class="relative z-10 inline-flex items-center self-start rounded-divider-tab px-md py-xs font-interface text-caption font-extrabold {look.tab}"
	>
		{look.says}
	</span>
	<button
		type="button"
		{onclick}
		aria-label={path ? `Destination: ${path}. Change` : 'Choose a destination'}
		class="flex flex-col gap-xs rounded-card rounded-tl-none border-2 px-md py-sm text-left {look.body} {FOCUS_RING}"
	>
		{#if path}
			<span class="line-clamp-2 break-words font-record text-card-name text-ink">{path}</span>
		{:else}
			<span class="font-record text-card-name text-ink-faded">No destination yet</span>
		{/if}
		<span class="flex items-center gap-xs font-interface text-caption text-ink-pencil">
			<Pencil size={12} aria-hidden="true" />
			{detail ??
				(path
					? 'Scan another location, or tap to switch'
					: 'Scan a location code · or tap to pick a location, Lend to… or Gone')}
		</span>
	</button>
</div>
