<script lang="ts">
	import type { Snippet } from 'svelte';
	import IndexCard from './IndexCard.svelte';
	import ItemPhoto from './ItemPhoto.svelte';
	import { isAutoCallNumber } from './callNumber';
	import type { PartIcon } from './partStyles';

	/**
	 * An item's full index card (DESIGN.md, Components > Index card): the call number (17px) and
	 * kind in the head line, then the typed name with its path, and one 96px square photo beside
	 * the name that opens the gallery (stand-in tile when there is none). Field lines (CardField),
	 * the photo strip and anything else go in `children`. Rod notch at the bottom centre; a stamp
	 * snippet is anchored bottom right. A withdrawn card strikes its name through.
	 */
	interface Props {
		name: string;
		callNumber?: string | null;
		/** Card kind on the right of the head line, e.g. "Tools · Power tools". */
		kind?: string;
		/** Breadcrumb under the name (Label, 13.5px); pass links or plain text. */
		path?: Snippet;
		/** Photo URL; empty shows the stand-in tile. */
		photo?: string | null;
		/** Glyph for the stand-in tile. */
		photoIcon?: PartIcon;
		/** Opens the gallery from the photo. */
		onphoto?: () => void;
		withdrawn?: boolean;
		/** A Stamp; it is placed bottom right. Use `<Stamp ... anchored />`. */
		stamp?: Snippet;
		children?: Snippet;
	}

	let {
		name,
		callNumber,
		kind,
		path,
		photo,
		photoIcon,
		onphoto,
		withdrawn = false,
		stamp,
		children,
	}: Props = $props();
</script>

{#snippet head()}
	{#if callNumber}
		<span
			class="font-record text-call-number-lg {isAutoCallNumber(callNumber)
				? 'font-normal text-ink-pencil'
				: 'text-ink'}">{callNumber}</span
		>
	{:else}
		<span></span>
	{/if}
{/snippet}

{#snippet aside()}
	{#if kind}<span class="text-caption text-ink-pencil">{kind}</span>{/if}
{/snippet}

<IndexCard {head} {aside} rod>
	<div class="mt-sm flex items-start justify-between gap-md">
		<div class="min-w-0">
			<h2
				class="font-record text-card-name {withdrawn
					? 'text-ink-faded line-through decoration-withdrawn-grey'
					: 'text-ink'}"
			>
				{name}
			</h2>
			{#if path}
				<div class="mt-[6px] flex flex-wrap items-center gap-hairline text-[13.5px] text-ink-faded">
					{@render path()}
				</div>
			{/if}
		</div>
		<ItemPhoto
			src={photo}
			alt={name}
			size="card"
			icon={photoIcon}
			onclick={onphoto}
			label="Open photos of {name}"
		/>
	</div>
	{@render children?.()}
	{#if stamp}
		<!-- keeps the anchored stamp clear of the typed lines above it -->
		<div class="h-[52px]" aria-hidden="true"></div>
		{@render stamp()}
	{/if}
</IndexCard>
