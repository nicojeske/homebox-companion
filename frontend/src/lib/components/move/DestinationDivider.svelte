<script lang="ts">
	import { Pencil } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	/**
	 * The Move task's Destination divider (DESIGN.md, Move task): a brass tab "Scanned items go
	 * to" on a body with a 2px brass border filled with the brass wash. The full path is typed at
	 * 22px; a 12px Pencil hint says how to switch. Tapping it opens the picker.
	 */
	interface Props {
		/** The Destination's title ("Home › Garage", "Lend to Jonas"), or '' while there is none. */
		path: string;
		/** The line under a Lend to or Gone title ("since today · items keep their place"). */
		detail?: string | null;
		onclick: () => void;
	}

	let { path, detail = null, onclick }: Props = $props();
</script>

<div class="flex flex-col" data-testid="destination-divider">
	<span
		class="relative z-[1] inline-flex items-center self-start rounded-divider-tab bg-brass-fill px-md py-xs font-interface text-caption font-extrabold text-on-brass"
	>
		Scanned items go to
	</span>
	<button
		type="button"
		{onclick}
		aria-label={path ? `Destination: ${path}. Change` : 'Choose a destination'}
		class="flex flex-col gap-xs rounded-card rounded-tl-none border-2 border-brass-fill bg-brass-wash px-md py-md text-left {FOCUS_RING}"
	>
		{#if path}
			<span class="break-words font-record text-card-name text-ink">{path}</span>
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
