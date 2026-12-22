<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import FullscreenPanel from '$lib/components/FullscreenPanel.svelte';
	import QuickAddFields from '$lib/components/quick-add/QuickAddFields.svelte';
	import ThumbnailEditor from '$lib/components/ThumbnailEditor.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { getObjectUrl, revokeObjectUrl } from '$lib/utils/objectUrl';
	import type { ThumbnailTransform } from '$lib/types';
	import CardTellAi from './CardTellAi.svelte';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import { cardFormFor, type CardFormSession } from '$lib/workflows/shelfCardForm.svelte';

	/**
	 * A card's form (spec #46, #173): Quick-add's fields in a full-screen sheet for one card.
	 * No save bar, no draft banner and no duplicate sheet; edits reach the card as they are made
	 * (`CardFormSession`). Done, the sheet's close and the browser's Back all return to the list,
	 * and all wait for a Name: it cannot be left empty. Opening adds a same-page history entry so
	 * Back closes only the sheet. A several-things card has Crop (the shelf photo's crop becomes
	 * its primary photo) and every card has Tell the AI what's wrong (#174); an answer of several
	 * items replaces the card in the list, so the sheet closes.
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
	let cropping = $state<{ file: File } | null>(null);

	const title = $derived(session?.form.field('name').value.trim() ?? '');

	/** Leave without storing the form: the card it was for is gone from the list. */
	function close(): void {
		if (entry) {
			entry = false;
			history.back();
		}
		onclose();
	}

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

	/** The panel's close (Esc, X): the crop editor on top takes its own Esc, so not this one. */
	function onpanelclose(): void {
		if (cropping) {
			open = true;
			return;
		}
		void leave();
	}

	async function startCrop(): Promise<void> {
		const file = await session?.shelfPhoto();
		if (file) cropping = { file };
		else showToast("Couldn't open the shelf photo", 'error');
	}

	/** Closed after the Esc that closed it reached the panel too (both listen on the window). */
	function closeCrop(): void {
		const file = cropping?.file;
		setTimeout(() => {
			cropping = null;
			if (file) revokeObjectUrl(file);
		}, 0);
	}

	function savedCrop(dataUrl: string, _index: number, transform: ThumbnailTransform): void {
		void fetch(dataUrl)
			.then((r) => r.blob())
			.then((blob) => {
				session?.applyCrop(new File([blob], 'crop.jpg', { type: 'image/jpeg' }), transform);
			});
		closeCrop();
	}

	async function tell(note: string): Promise<boolean> {
		if (!session) return false;
		const result = await session.tellAi(note);
		if (result === 'split') {
			showToast('Split into more cards', 'success');
			close();
		} else if (result === 'nothing') showToast('The AI had nothing to change', 'info');
		else if (result === 'applied') showToast('Updated from your note', 'success');
		return result === 'applied';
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
	<FullscreenPanel bind:open title={title || 'New card'} onclose={onpanelclose}>
		{#snippet headerActions()}
			<Button variant="primary" size="sm" onclick={() => void leave()}>Done</Button>
		{/snippet}
		{#if session.ready}
			<QuickAddFields {session}>
				{#snippet photoActions()}
					{#if session.canCrop}
						<div class="flex flex-wrap gap-sm">
							<Button variant="line" size="sm" onclick={() => void startCrop()}>Crop</Button>
							{#if session.cropped}
								<Button variant="line" size="sm" onclick={() => void session.useWholePhoto()}
									>Use whole photo</Button
								>
							{/if}
						</div>
					{/if}
				{/snippet}
				{#snippet footer()}
					<CardTellAi telling={session.telling} ontell={tell} />
				{/snippet}
			</QuickAddFields>
			{#if session.blocker}
				<p class="mt-md text-label text-ink-faded" role="status">{session.blocker}</p>
			{/if}
		{/if}
	</FullscreenPanel>
{/if}

<!-- After the panel: both sit at the modal layer, so the editor must come later to be on top. -->
{#if cropping && session}
	<ThumbnailEditor
		images={[{ file: cropping.file, dataUrl: getObjectUrl(cropping.file) }]}
		itemName={title}
		initialTransform={session.cropTransform}
		onSave={savedCrop}
		onClose={closeCrop}
	/>
{/if}
