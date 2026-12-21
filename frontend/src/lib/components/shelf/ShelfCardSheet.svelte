<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import FullscreenPanel from '$lib/components/FullscreenPanel.svelte';
	import QuickAddFields from '$lib/components/quick-add/QuickAddFields.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import { cardFormFor, type CardFormSession } from '$lib/workflows/shelfCardForm.svelte';

	/**
	 * A card's form (spec #46, #173): Quick-add's fields in a full-screen sheet for one card.
	 * No save bar, no draft banner and no duplicate sheet; edits reach the card as they are made
	 * (`CardFormSession`). Done, the sheet's close and the browser's Back all return to the list,
	 * and all wait for a Name: it cannot be left empty. Opening adds a same-page history entry so
	 * Back closes only the sheet.
	 */
	let {
		cardId,
		onclose,
		onsession,
	}: {
		cardId: string;
		onclose: () => void;
		/** The open form's session, so scans go to this card while it is open (#175). */
		onsession?: (session: CardFormSession | null) => void;
	} = $props();

	// The card is read once: the form owns its edits from here on.
	// svelte-ignore state_referenced_locally
	const session = cardFormFor(cardId);
	let open = $state(true);
	let entry = false;
	let leaving = false;

	const title = $derived(session?.form.field('name').value.trim() ?? '');

	async function leave(): Promise<void> {
		if (!session || leaving) return;
		leaving = true;
		try {
			if (!(await session.finish())) {
				open = true;
				showToast('Give the card a name first', 'warning');
				return;
			}
			if (entry) {
				entry = false;
				history.back();
			}
			onclose();
		} finally {
			leaving = false;
		}
	}

	/** Ctrl+V of an image adds it as a photo, as in Quick-add. */
	function onpaste(event: ClipboardEvent): void {
		const images = clipboardImages(event.clipboardData);
		if (images.length === 0 || !session) return;
		event.preventDefault();
		session.photos.add(images);
	}

	onMount(() => {
		if (!session) {
			onclose();
			return;
		}
		pushState('', { ...page.state, cardForm: true });
		entry = true;
		onsession?.(session);
		let stop: (() => void) | undefined;
		let gone = false;
		void session.open().then(() => {
			if (!gone) stop = session.watch();
		});
		const onpop = () => {
			if (!entry) return;
			// Back took the sheet's entry off: leave, or hold the sheet when it cannot be left.
			entry = false;
			void session.finish().then((ok) => {
				if (ok) return onclose();
				pushState('', { ...page.state, cardForm: true });
				entry = true;
				showToast('Give the card a name first', 'warning');
			});
		};
		window.addEventListener('popstate', onpop);
		return () => {
			gone = true;
			onsession?.(null);
			window.removeEventListener('popstate', onpop);
			stop?.();
		};
	});
</script>

<svelte:window {onpaste} />

{#if session}
	<FullscreenPanel bind:open title={title || 'New card'} onclose={() => void leave()}>
		{#snippet headerActions()}
			<Button variant="primary" size="sm" onclick={() => void leave()}>Done</Button>
		{/snippet}
		{#if session.ready}
			<QuickAddFields {session} />
			{#if session.blocker}
				<p class="mt-md text-label text-ink-faded" role="status">{session.blocker}</p>
			{/if}
		{/if}
	</FullscreenPanel>
{/if}
