<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import type { OpenTileRow } from '$lib/shelf/review';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import TilePhoto from './TilePhoto.svelte';

	/**
	 * A tile that gave no items, as a row on Review (#205): its photo, what happened and why, and
	 * the three ways on: Retry (Read, when it was never read), Add by hand, Remove. Submit all
	 * waits for it. Late Red is for the one whose reading failed. `busy` while it is read or added: only Remove is left then.
	 */
	interface Props {
		row: OpenTileRow;
		busy?: boolean;
		onretry: () => void;
		onhand: () => void;
		onremove: () => void;
	}
	let { row, busy = false, onretry, onhand, onremove }: Props = $props();
	const failed = $derived(row.kind === 'failed');
</script>

<li
	data-look={row.tileId}
	class="rounded-card border data-[flagged]:ring-2 data-[flagged]:ring-late-red {failed
		? 'border-late-red'
		: 'border-card-edge'} bg-card-stock"
	aria-busy={busy}
>
	<div class="flex items-center gap-md p-sm">
		<span class="size-14 shrink-0 overflow-hidden rounded-tag bg-oak-raised">
			{#if row.photoId}
				{@const photoId = row.photoId}
				{#key photoId}
					<TilePhoto
						load={() => shelfSession.photoBlob(photoId)}
						alt="Photo of tile {row.position}"
					/>
				{/key}
			{/if}
		</span>
		<span class="min-w-0 flex-1" role={failed ? 'alert' : undefined}>
			<span class="block text-body font-semibold text-ink">{row.title}</span>
			{#if row.reason}
				<span class="block text-caption {failed ? 'text-late-red' : 'text-ink-faded'}"
					>{row.reason}</span
				>
			{/if}
		</span>
	</div>
	<div class="flex flex-wrap gap-sm border-t border-ruled-line p-sm">
		<Button variant="line" size="sm" loading={busy} onclick={onretry}
			>{row.kind === 'unread' ? 'Read' : 'Retry'}</Button
		>
		<Button variant="line" size="sm" disabled={busy} onclick={onhand}>Add by hand</Button>
		<Button variant="line" size="sm" onclick={onremove}>Remove</Button>
	</div>
</li>
