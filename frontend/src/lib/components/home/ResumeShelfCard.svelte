<script lang="ts">
	import { Ellipsis, ImageIcon } from 'lucide-svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import type { ResumeShelf } from './home';

	/**
	 * Home's Resume shelf scan card (spec #46, Needs attention, touch only): the first photo, the
	 * shelf's path, how many tiles or cards and how long ago it was touched. The body is a link
	 * that resumes at the session's step; the card's ⋯ (a sibling, a button cannot sit inside the
	 * link) offers Discard, which asks first.
	 */
	let { card, href, ondiscard }: { card: ResumeShelf; href: string; ondiscard: () => void } =
		$props();

	let url = $state<string | null>(null);
	let menuOpen = $state(false);
	let confirming = $state(false);

	$effect(() => {
		const photo = card.photo;
		if (!photo) {
			url = null;
			return;
		}
		const made = URL.createObjectURL(photo);
		url = made;
		return () => URL.revokeObjectURL(made);
	});
</script>

<IndexCard title="Resume shelf scan">
	{#snippet aside()}
		<span class="relative">
			<button
				type="button"
				class="relative rounded-tag p-xs text-ink-faded hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
				aria-label="Shelf scan options"
				aria-expanded={menuOpen}
				onclick={() => (menuOpen = !menuOpen)}
			>
				<Ellipsis size={18} aria-hidden="true" />
			</button>
			{#if menuOpen}
				<button
					type="button"
					class="absolute right-0 top-full z-10 mt-xs whitespace-nowrap rounded-card border border-card-edge bg-card-stock px-gutter py-sm text-body text-late-red shadow-card-lift {FOCUS_RING}"
					onclick={() => {
						menuOpen = false;
						confirming = true;
					}}>Discard</button
				>
			{/if}
		</span>
	{/snippet}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved by the caller -->
	<a {href} class="mt-sm flex items-center gap-md rounded-tag {FOCUS_RING}">
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		<span
			class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-card border border-card-edge bg-oak-raised text-ink-pencil"
		>
			{#if url}
				<img src={url} alt="" class="h-full w-full object-cover" />
			{:else}
				<ImageIcon size={20} aria-hidden="true" />
			{/if}
		</span>
		<span class="flex min-w-0 flex-col">
			<span class="truncate text-body font-semibold text-ink">{card.path}</span>
			<span class="text-label text-ink-faded">{card.count} · {card.age}</span>
		</span>
	</a>
</IndexCard>

<ConfirmDialog
	open={confirming}
	title="Discard this shelf scan?"
	message="The photos and items of the shelf scan you have open are thrown away."
	confirmLabel="Discard"
	danger
	onConfirm={() => {
		confirming = false;
		ondiscard();
	}}
	onCancel={() => (confirming = false)}
/>
