<script lang="ts">
	import { onMount } from 'svelte';
	import { ChevronLeft, ChevronRight } from 'lucide-svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import FullscreenPanel from '$lib/components/FullscreenPanel.svelte';
	import QuickAddFields from '$lib/components/quick-add/QuickAddFields.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import type { TellResult } from '$lib/workflows/quickAddAi.svelte';
	import type { ShelfCardPager } from '$lib/workflows/shelfCardPager.svelte';

	/**
	 * A card's form (spec #46, #173, #207): Quick-add's fields in a full-screen sheet, card after
	 * card. No save bar, no draft banner and no duplicate sheet; edits reach the card as they are
	 * made (`CardFormSession`). Previous and Next (`ShelfCardPager`) change the card in place, Leave
	 * out moves it to Left out; Done, Esc and the browser's Back return to the list. All of them
	 * keep the edits, with or without a Name. Opening adds one same-page history entry, whatever
	 * cards are visited, so Back closes only the sheet. When Tell the AI answers with several items
	 * they replace the card in the list, so the sheet closes.
	 */
	let { cards }: { cards: ShelfCardPager } = $props();

	const session = $derived(cards.session);
	const title = $derived(session?.form.field('name').value.trim() || 'No name yet');
	let open = $state(true);
	/** The sheet's history entry is still there. */
	let entry = false;

	/** Do it; when that left the sheet for the list, its history entry goes too. */
	async function go(move: Promise<void>): Promise<void> {
		await move;
		if (cards.session || !entry) return;
		entry = false;
		history.back();
	}

	function onpanelclose(): void {
		// The panel hides itself; this one goes when the card is stored.
		open = true;
		void go(cards.toList());
	}

	/** Tell the AI split the card: the new cards are on the list, this one is gone. */
	function told(result: TellResult): void {
		if (result !== 'split' || !session?.gone) return;
		showToast('Split into more cards', 'success');
		void go(cards.toList());
	}

	/** Ctrl+V of an image adds it as a photo, as in Quick-add. */
	function onpaste(event: ClipboardEvent): void {
		const images = clipboardImages(event.clipboardData);
		if (images.length === 0 || !session?.ready) return;
		event.preventDefault();
		session.photos.add(images);
	}

	onMount(() => {
		pushState('', { ...page.state, cardForm: true });
		entry = true;
		// Back took the entry off.
		const onpop = () => {
			if (!entry) return;
			entry = false;
			void cards.toList();
		};
		window.addEventListener('popstate', onpop);
		return () => {
			window.removeEventListener('popstate', onpop);
			cards.dispose();
		};
	});
</script>

<svelte:window {onpaste} />

{#if session}
	<FullscreenPanel
		bind:open
		{title}
		onclose={onpanelclose}
		closeButton={false}
		contentKey={session}
	>
		{#snippet headerActions()}
			<Button variant="text" size="sm" onclick={() => void go(cards.leaveOut())}>Leave out</Button>
			<Button variant="primary" size="sm" onclick={() => void go(cards.toList())}>Done</Button>
		{/snippet}
		{#if session.ready}
			<QuickAddFields {session} ontold={told} />
		{/if}
		{#snippet footer()}
			<div class="flex items-center justify-between gap-md">
				<Button
					variant="line"
					disabled={!cards.previousId}
					onclick={() => void go(cards.previous())}
				>
					<ChevronLeft size={18} aria-hidden="true" />Previous
				</Button>
				<p class="text-label tabular-nums text-ink-faded" aria-live="polite">
					{cards.place.at} of {cards.place.of}
				</p>
				<Button variant="line" disabled={!cards.nextId} onclick={() => void go(cards.next())}>
					Next<ChevronRight size={18} aria-hidden="true" />
				</Button>
			</div>
		{/snippet}
	</FullscreenPanel>
{/if}
