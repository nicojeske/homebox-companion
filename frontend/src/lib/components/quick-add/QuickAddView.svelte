<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import type { QuickAdd } from '$lib/workflows/quickAdd.svelte';
	import { offersOneMore } from '$lib/workflows/quickAddOneMore.svelte';
	import Button from '$lib/components/Button.svelte';
	import CameraInput from '$lib/components/photos/CameraInput.svelte';
	import { device } from '$lib/stores/device.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { notify } from '$lib/services/undoableToast';
	import type { DuplicateCandidate } from '$lib/api/items';
	import ConfirmationCard from './ConfirmationCard.svelte';
	import DuplicateSheet from './DuplicateSheet.svelte';
	import QuickAddFields from './QuickAddFields.svelte';
	import SaveBar from './SaveBar.svelte';
	import ThisIsItSheet from './ThisIsItSheet.svelte';

	/**
	 * Quick-add (spec #42): one scrolling form for one item. Phone: one column. From 1024px,
	 * DESIGN.md's Cabinet panes: the photo column on the left (photos) and the ruled two-column form on the right. After a save the confirmation card
	 * replaces the form. The page only hosts this; state lives in `QuickAdd` (`lib/workflows`).
	 */
	let { add }: { add: QuickAdd } = $props();

	let fields = $state<QuickAddFields>();
	let nextCamera = $state<CameraInput>();

	/** Show the field that stops the save, if one does. */
	function toFault(): void {
		if (add.fault) fields?.reveal(add.fault);
	}

	// A typed tag stopped the save (it may answer after the tap).
	$effect(() => {
		if (add.tagStopped) untrack(() => fields?.reveal('assetTag'));
	});

	function save(): void {
		// The save checks the values before it first waits, so the fault is known right after.
		void add.save();
		toFault();
	}

	/** Straight from the tap: the camera opens only inside one. */
	function photograph(): void {
		if (add.photographNext()) nextCamera?.open();
		else toFault();
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && add.phase === 'form') {
			event.preventDefault();
			save();
		}
	}

	/** Ctrl+V of an image anywhere on the form adds it; text pastes go on as usual. */
	function onpaste(event: ClipboardEvent): void {
		if (add.phase !== 'form') return;
		const images = clipboardImages(event.clipboardData);
		if (images.length === 0) return;
		event.preventDefault();
		add.photos.add(images);
	}

	function openItem(): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		if (add.saved) void goto(resolveNavHref(`/items/${add.saved.id}`));
	}

	function openExisting(id: string): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(`/items/${id}`));
	}

	/** Open it: the item opens, the draft stays for later. */
	function openIt(id: string): void {
		add.dismissDuplicates();
		openExisting(id);
	}

	async function updateThis(candidate: DuplicateCandidate): Promise<void> {
		if ((await add.thisIsIt.begin(candidate)) === 'nothing') openIt(candidate.id);
	}

	async function updateAndOpen(): Promise<void> {
		const target = add.thisIsIt.target;
		if (target && (await add.thisIsIt.apply())) openExisting(target.id);
	}

	// A preset way in while a draft exists: Add to current draft (toast with Undo) or Start new.
	let confirmingNew = $state(false);

	function addToDraft(): void {
		const applied = add.addToDraft();
		if (applied) notify(applied.message, applied.undo);
	}

	function startNew(): void {
		confirmingNew = false;
		add.startNew();
	}
</script>

<svelte:window {onkeydown} {onpaste} />

<!-- Outside the form: it has to stay while the save replaces what is on screen. -->
{#if device.isTouch}
	<CameraInput
		bind:this={nextCamera}
		accept="image/*,.heic,.heif"
		onphoto={(file) => add.takeShot(file)}
	/>
{/if}

{#if add.phase === 'saved' && add.saved}
	<ConfirmationCard
		saved={add.saved}
		photos={add.photoSummary}
		retrying={add.saving}
		onretry={() => void add.retryPhotos()}
		onopen={openItem}
		onadd={() => add.addAnother()}
		onphotos={(files) => void add.savedCard.addPhotos(files)}
		onprint={() => void add.savedCard.printTag()}
		onundo={() => void add.savedCard.undo()}
	/>
{:else}
	{#if add.draftRestored}
		<div
			role="status"
			class="mb-md flex items-center justify-between gap-md rounded-card border border-card-edge bg-card-stock px-lg py-sm text-label text-ink"
		>
			<span>Your draft from earlier is back</span>
			<Button variant="line" disabled={add.saving} onclick={() => add.clear()}>Discard</Button>
		</div>
	{/if}
	{#if add.pendingChoice}
		{@const choice = add.pendingChoice}
		<div
			role="group"
			aria-label="Add to the draft or start new"
			class="mb-md flex flex-wrap items-center justify-between gap-md rounded-card border border-card-edge bg-card-stock px-lg py-sm text-label text-ink"
		>
			<span class="min-w-0 break-words">{choice.draft}</span>
			<span class="flex flex-wrap gap-sm">
				<Button variant="primary" disabled={add.saving} onclick={addToDraft}>{choice.add}</Button>
				<Button variant="line" disabled={add.saving} onclick={() => (confirmingNew = true)}
					>{choice.fresh}</Button
				>
			</span>
		</div>
	{/if}
	{#if add.scanning}
		<p class="mb-md text-label text-ink-faded">
			Listening: a spare tag, location tag or product barcode fills this form
		</p>
	{/if}
	{#if add.hasContent && !add.draftRestored}
		<div class="flex justify-end">
			<Button variant="text" size="sm" disabled={add.saving} onclick={() => add.clear()}
				>Clear</Button
			>
		</div>
	{/if}
	<QuickAddFields bind:this={fields} session={add}>
		{#snippet footer()}
			<SaveBar {add} onsave={save} onfault={toFault} onphotograph={photograph} />
		{/snippet}
	</QuickAddFields>
{/if}

<DuplicateSheet
	open={add.duplicates.length > 0 && !add.thisIsIt.open}
	candidates={add.duplicates}
	onanother={() => void add.anotherOne()}
	onjustopen={(candidate) => openIt(candidate.id)}
	busy={add.oneMore.busy}
	onclose={() => add.dismissDuplicates()}
>
	{#snippet action(candidate)}
		{@const more = offersOneMore(candidate)}
		{#if more}
			<Button
				variant={add.oneMore.drops ? 'line' : 'primary'}
				size="sm"
				loading={add.oneMore.busy}
				onclick={() => void add.oneMore.choose(candidate)}>One more of these</Button
			>
		{/if}
		<Button
			variant={more && !add.oneMore.drops ? 'line' : 'primary'}
			size="sm"
			loading={add.thisIsIt.loading}
			disabled={add.oneMore.busy}
			onclick={() => void updateThis(candidate)}>Update this item</Button
		>
	{/snippet}
</DuplicateSheet>
<ThisIsItSheet
	flow={add.thisIsIt}
	onupdate={() => void updateAndOpen()}
	onjustopen={() => add.thisIsIt.target && openIt(add.thisIsIt.target.id)}
/>
<ConfirmDialog
	open={add.oneMore.confirming !== null}
	title="Discard this draft?"
	message={`${add.oneMore.confirming?.name ?? 'The existing item'} gets one more. The photos and asset tag on your form are dropped.`}
	confirmLabel="Add one and discard"
	onConfirm={() => void add.oneMore.confirm()}
	onCancel={() => add.oneMore.cancel()}
/>
<ConfirmDialog
	open={confirmingNew}
	title="Start a new item?"
	message="The draft you have is thrown away."
	confirmLabel="Discard draft"
	onConfirm={startNew}
	onCancel={() => (confirmingNew = false)}
/>
