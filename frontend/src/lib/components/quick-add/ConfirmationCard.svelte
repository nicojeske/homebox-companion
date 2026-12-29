<script lang="ts">
	import { Check, Printer } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import LabelledPhotoAdd from '$lib/components/photos/LabelledPhotoAdd.svelte';
	import PrinterReason from '$lib/components/PrinterReason.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { isTagged } from '$lib/utils/assetId';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import type { SavedItem } from '$lib/workflows/quickAdd.svelte';
	import { PROBLEM_LABELS } from './sourceLabels';

	/**
	 * What replaces the form after a save (spec #42): the photo, name, location path and asset ID,
	 * the hints from the problems check, then Add another and Open item. "No photo" and "Not
	 * tagged" are fixed right here (#199); the other hints are plain text. "No photo" waits while
	 * photos are still to retry. An item without a tag always offers Print tag. Undo takes the
	 * save back (`saved.undoable`).
	 */
	interface Props {
		saved: SavedItem;
		/** Photos given to upload, and how many are still waiting for a retry. */
		photos?: { total: number; failed: number };
		retrying?: boolean;
		onretry?: () => void;
		onopen: () => void;
		onadd: () => void;
		/** Photos for the saved item, from the "No photo" hint. */
		onphotos: (files: File[]) => void;
		/** Call straight from the click: the printer picker needs the gesture. */
		onprint: () => void;
		onundo: () => void;
	}

	let {
		saved,
		photos = { total: 0, failed: 0 },
		retrying = false,
		onretry,
		onopen,
		onadd,
		onphotos,
		onprint,
		onundo,
	}: Props = $props();

	const photo = $derived(saved.photo);
	const hints = $derived.by(() => {
		const shown = saved.problems.filter((p) => p !== 'no_photo' || photos.failed === 0);
		if (!isTagged(saved.assetId) && !shown.includes('not_tagged')) shown.push('not_tagged');
		return shown;
	});
	let photoUrl = $state<string | null>(null);
	// The card's own URL: the form's photo list revokes its URLs as the photos go up.
	$effect(() => {
		if (!photo) return;
		const url = URL.createObjectURL(photo);
		photoUrl = url;
		return () => {
			URL.revokeObjectURL(url);
			photoUrl = null;
		};
	});
</script>

<section aria-label="Item saved" class="mx-auto flex max-w-xl flex-col gap-md">
	<IndexCard title="Saved">
		{#snippet aside()}
			<Check size={16} class="text-ink-faded" aria-hidden="true" />
		{/snippet}
		<div class="flex gap-md py-sm">
			<ItemPhoto src={photoUrl} alt={saved.name} size="card" />
			<div class="flex min-w-0 flex-col gap-xs">
				<p class="font-record text-typed-entry text-ink">{saved.name}</p>
				<p class="text-label text-ink-faded">{saved.path}</p>
				{#if saved.assetId}
					<p class="font-record text-call-number-lg text-ink">{saved.assetId}</p>
				{/if}
			</div>
		</div>
		{#if photos.failed > 0}
			<p
				role="alert"
				class="flex flex-wrap items-center gap-sm border-t border-ruled-line py-sm text-label text-late-red"
			>
				<span
					>{photos.failed} of {photos.total}
					{photos.total === 1 ? 'photo' : 'photos'} didn't upload</span
				>
				<span aria-hidden="true">·</span>
				<Button variant="line" size="sm" onclick={onretry} loading={retrying}>Retry</Button>
			</p>
		{/if}
		{#if saved.photoError}
			<p role="alert" class="border-t border-ruled-line py-sm text-label text-late-red">
				{saved.photoError}
			</p>
		{/if}
		{#if hints.length > 0}
			<div class="flex flex-col gap-xs border-t border-ruled-line py-sm">
				<ul class="flex flex-col items-start gap-sm" aria-label="Hints">
					{#each hints as problem (problem)}
						{#if problem === 'no_photo'}
							<li class="w-full">
								<LabelledPhotoAdd
									label="{PROBLEM_LABELS.no_photo} · Add one"
									busy={saved.addingPhoto}
									onfiles={onphotos}
								/>
							</li>
						{:else if problem === 'not_tagged'}
							<li class="flex flex-col items-start gap-xs">
								<Button
									variant="line"
									size="sm"
									onclick={onprint}
									disabled={printerSettings.printDisabledReason !== null}
									loading={saved.printing}
								>
									<Printer size={16} />
									{PROBLEM_LABELS.not_tagged} · Print tag
								</Button>
								{#if printerSettings.printDisabledReason !== null}
									<PrinterReason />
									<p class="text-caption text-ink-faded">
										{device.isTouch
											? 'You can scan a spare tag instead.'
											: 'A spare tag can be scanned on a phone instead.'}
									</p>
								{/if}
							</li>
						{:else}
							<li class="text-label text-ink">
								{problem === 'catch_all' && saved.catchAll
									? `${PROBLEM_LABELS[problem]}: ${saved.catchAll.name}`
									: PROBLEM_LABELS[problem]}
							</li>
						{/if}
					{/each}
				</ul>
				<p class="text-caption text-ink-faded">Fix later in Cleanup, or now from the item page</p>
			</div>
		{/if}
	</IndexCard>
	<div class="flex flex-wrap gap-sm">
		<Button variant="primary" onclick={onadd} disabled={saved.undoing}>Add another</Button>
		<Button variant="line" onclick={onopen}>Open item</Button>
		{#if saved.undoable}
			<Button
				variant="text"
				onclick={onundo}
				loading={saved.undoing}
				disabled={retrying || saved.printing || saved.addingPhoto}>Undo</Button
			>
		{/if}
	</div>
</section>
