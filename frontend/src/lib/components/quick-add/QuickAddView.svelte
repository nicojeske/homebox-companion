<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import { MORE_FIELDS } from '$lib/workflows/quickAddForm.svelte';
	import type { QuickAdd } from '$lib/workflows/quickAdd.svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import type { DuplicateCandidate } from '$lib/api/items';
	import LookupCard from './LookupCard.svelte';
	import AssetTagField from './AssetTagField.svelte';
	import ConfirmationCard from './ConfirmationCard.svelte';
	import DuplicateSheet from './DuplicateSheet.svelte';
	import LocationField from './LocationField.svelte';
	import PhotosField from './PhotosField.svelte';
	import QuickField from './QuickField.svelte';
	import SaveBar from './SaveBar.svelte';
	import TagsField from './TagsField.svelte';
	import ThisIsItSheet from './ThisIsItSheet.svelte';

	/**
	 * Quick-add (spec #42): one scrolling form for one item. Phone: one column. From 1024px,
	 * DESIGN.md's Cabinet panes: the photo column on the left (photos) and the ruled two-column form on the right. After a save the confirmation card
	 * replaces the form. The page only hosts this; state lives in `QuickAdd` (`lib/workflows`).
	 */
	let { add }: { add: QuickAdd } = $props();

	const form = $derived(add.form);

	function save(): void {
		void add.save();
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

	// The duplicate sheet's Just open: confirm, then open the existing item and drop the draft.
	let opening = $state<DuplicateCandidate | null>(null);

	function openAndDiscard(target: DuplicateCandidate): void {
		add.discardDraft();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(`/items/${target.id}`));
	}

	function justOpen(): void {
		const target = opening;
		if (!target) return;
		opening = null;
		openAndDiscard(target);
	}

	// This is it: the checklist of what the draft gives the existing item. With nothing to tick it
	// just opens the item, asking first only when the draft holds more than presets.
	async function thisIsIt(candidate: DuplicateCandidate): Promise<void> {
		const outcome = await add.thisIsIt.begin(candidate);
		if (outcome !== 'nothing') return;
		if (add.thisIsIt.draftHoldsMore) opening = candidate;
		else openAndDiscard(candidate);
	}

	async function updateAndOpen(): Promise<void> {
		const target = add.thisIsIt.target;
		if (target && (await add.thisIsIt.apply())) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			void goto(resolveNavHref(`/items/${target.id}`));
		}
	}

	function justOpenFromChecklist(): void {
		const target = add.thisIsIt.target;
		add.thisIsIt.close();
		opening = target;
	}

	// A preset way in while a draft exists: Add to current draft (toast with Undo) or Start new.
	const UNDO_TOAST_MS = 10_000;
	let confirmingNew = $state(false);

	function addToDraft(): void {
		const applied = add.addToDraft();
		if (!applied) return;
		showToast(applied.message, 'success', UNDO_TOAST_MS, {
			action: { label: 'Undo', run: applied.undo },
		});
	}

	function startNew(): void {
		confirmingNew = false;
		add.startNew();
	}

	const NUMERIC: Partial<Record<(typeof MORE_FIELDS)[number], 'numeric' | 'decimal'>> = {
		price: 'decimal',
		barcode: 'numeric',
	};
</script>

<svelte:window {onkeydown} {onpaste} />

{#if add.phase === 'saved' && add.saved}
	<ConfirmationCard
		saved={add.saved}
		photos={add.photoSummary}
		retrying={add.saving}
		onretry={() => void add.retryPhotos()}
		onopen={openItem}
		onadd={() => add.addAnother()}
	/>
{:else}
	{#if add.draftRestored}
		<div
			role="status"
			class="mb-md flex items-center justify-between gap-md rounded-card border border-card-edge bg-card-stock px-lg py-sm text-label text-ink"
		>
			<span>Your draft from earlier is back</span>
			<Button variant="line" onclick={() => add.discardDraft()}>Discard</Button>
		</div>
	{/if}
	{#if add.pendingPreset}
		<div
			role="group"
			aria-label="Add to the draft or start new"
			class="mb-md flex flex-wrap items-center justify-between gap-md rounded-card border border-card-edge bg-card-stock px-lg py-sm text-label text-ink"
		>
			<span>You have a draft in progress.</span>
			<span class="flex gap-sm">
				<Button variant="primary" onclick={addToDraft}>Add to current draft</Button>
				<Button variant="line" onclick={() => (confirmingNew = true)}>Start new</Button>
			</span>
		</div>
	{/if}
	{#if add.scanning}
		<p class="mb-md text-label text-ink-faded">
			Listening: a spare tag, location tag or product barcode fills this form
		</p>
	{/if}
	<div
		class="grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(320px,440px)_minmax(0,1fr)]"
	>
		<div class="flex min-w-0 flex-col gap-sm">
			<PhotosField photos={add.photos} />
			{#if add.ai.statusText}
				<p
					role="status"
					data-testid="ai-status"
					class="text-label {add.ai.status === 'unavailable' ? 'text-ink-faded' : 'text-ink'}"
				>
					{add.ai.statusText}
				</p>
			{/if}
		</div>

		<div class="flex min-w-0 flex-col gap-md">
			{#if form.lookup}
				<LookupCard
					lookup={form.lookup}
					loading={add.barcode.loading}
					onagain={() => void add.barcode.again()}
				/>
			{/if}
			<div
				class="grid grid-cols-1 rounded-card border border-card-edge bg-card-stock px-lg pb-sm lg:grid-cols-2 lg:gap-x-section"
			>
				<QuickField {form} name="name" wide />
				<LocationField {form} />
				<QuickField {form} name="quantity" inputmode="numeric" />
				<TagsField {form} />
				<AssetTagField {add} />
				<QuickField {form} name="description" multiline wide />
				<details class="group border-b border-ruled-line py-xs lg:col-span-2">
					<summary
						class="flex min-h-touch cursor-pointer list-none items-center text-label font-semibold text-ink-faded"
						>{form.moreSummary}</summary
					>
					<div class="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-section">
						{#each MORE_FIELDS as name (name)}
							<QuickField
								{form}
								{name}
								inputmode={NUMERIC[name]}
								multiline={name === 'notes'}
								wide={name === 'notes'}
								oncommit={name === 'barcode' ? () => void add.barcode.commit() : undefined}
							/>
						{/each}
					</div>
				</details>
			</div>
			<SaveBar {add} onsave={save} />
		</div>
	</div>
{/if}

<DuplicateSheet
	open={add.duplicates.length > 0 && !add.thisIsIt.open}
	candidates={add.duplicates}
	onanother={() => void add.anotherOne()}
	onjustopen={(candidate) => (opening = candidate)}
	onclose={() => add.dismissDuplicates()}
>
	{#snippet action(candidate)}
		<Button
			variant="primary"
			size="sm"
			loading={add.thisIsIt.loading}
			onclick={() => void thisIsIt(candidate)}>This is it</Button
		>
	{/snippet}
</DuplicateSheet>
<ThisIsItSheet
	flow={add.thisIsIt}
	onupdate={() => void updateAndOpen()}
	onjustopen={justOpenFromChecklist}
/>
<ConfirmDialog
	open={opening !== null}
	title="Discard this draft?"
	message={`${opening?.name ?? 'The existing item'} opens and the item you were adding is dropped.`}
	confirmLabel="Discard draft"
	onConfirm={justOpen}
	onCancel={() => (opening = null)}
/>
<ConfirmDialog
	open={confirmingNew}
	title="Start a new item?"
	message="The draft you have is thrown away."
	confirmLabel="Discard draft"
	onConfirm={startNew}
	onCancel={() => (confirmingNew = false)}
/>
