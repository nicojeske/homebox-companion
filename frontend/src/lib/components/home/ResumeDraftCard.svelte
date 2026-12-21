<script lang="ts">
	import { ImageIcon } from 'lucide-svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import type { ResumeDraftCard } from './home';

	/**
	 * Home's Resume draft card (spec #42, Needs attention): the Quick-add draft's first photo, its
	 * name ("Unnamed item" when it has none) and how long ago it was last edited. The whole card
	 * opens `/add`, which restores the draft.
	 */
	let { card, href }: { card: ResumeDraftCard; href: string } = $props();

	let url = $state<string | null>(null);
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

<IndexCard title="Resume draft" {href}>
	<span class="mt-sm flex items-center gap-md">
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
			<span class="truncate text-body font-semibold text-ink">{card.name}</span>
			<span class="text-label text-ink-faded">Edited {card.age}</span>
		</span>
	</span>
</IndexCard>
