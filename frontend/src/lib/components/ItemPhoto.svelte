<script lang="ts">
	import { Package } from 'lucide-svelte';
	import { PHOTO_SIZE, photoTile, type PhotoSize } from './itemPhoto';
	import { FOCUS_RING, type PartIcon } from './partStyles';

	/**
	 * An item's photo slot (DESIGN.md, Components > Item photos): a square object-cover crop with
	 * 3px corners, 42px in a drawer entry and 96px beside a full card's name. With no photo (or one
	 * that fails to load) a stand-in tile with a lucide glyph: dark in Night, pale in Day.
	 * Real photos are never tinted or filtered.
	 */
	interface Props {
		/** Image URL (usually a blob URL from items.getThumbnailUrl); empty for none. */
		src?: string | null;
		/** Alt text for the real photo, e.g. the item name. */
		alt?: string;
		size?: PhotoSize;
		/** Glyph on the stand-in tile. */
		icon?: PartIcon;
		/** Makes the slot a button, e.g. to open the gallery from a full card. */
		onclick?: () => void;
		/** Accessible name when the slot is a button. */
		label?: string;
	}

	let {
		src = null,
		alt = '',
		size = 'entry',
		icon: Icon = Package,
		onclick,
		label = 'Open photos',
	}: Props = $props();

	let failedSrc = $state<string | null>(null);
	const tile = $derived(photoTile(src, { failed: !!src && failedSrc === src }));
	const px = $derived(PHOTO_SIZE[size]);
</script>

{#snippet face()}
	{#if tile.kind === 'photo'}
		<img
			src={tile.src}
			{alt}
			class="h-full w-full rounded-tag object-cover"
			draggable="false"
			onerror={() => (failedSrc = tile.kind === 'photo' ? tile.src : null)}
		/>
	{:else}
		<span
			class="grid h-full w-full place-items-center rounded-tag bg-tab-ledge text-ink-faded"
			aria-hidden="true"
		>
			<Icon size={Math.round(px * 0.45)} />
		</span>
	{/if}
{/snippet}

{#if onclick}
	<button
		type="button"
		class="relative block shrink-0 rounded-tag {FOCUS_RING}"
		style="width: {px}px; height: {px}px;"
		aria-label={label}
		{onclick}
	>
		{@render face()}
	</button>
{:else}
	<span class="block shrink-0" style="width: {px}px; height: {px}px;">
		{@render face()}
	</span>
{/if}
