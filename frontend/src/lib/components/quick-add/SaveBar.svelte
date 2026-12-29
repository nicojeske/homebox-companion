<script lang="ts">
	import { Camera } from 'lucide-svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import Button from '$lib/components/Button.svelte';
	import { device } from '$lib/stores/device.svelte';
	import type { QuickAdd } from '$lib/workflows/quickAdd.svelte';
	import { FIELD_LABELS } from '$lib/workflows/quickAddForm.svelte';

	/**
	 * The save bar (spec #42), in the shared `BottomBar`: the draft's real state ("Saving draft…", "Draft saved on this
	 * device", or that it could not be kept) and Save. While Name or Location is missing, Save is disabled and the bar names what, in red
	 * once something was entered (not while the AI is still reading, which may fill it). While the
	 * AI reads, the button is "Save without AI" and not the primary look, and the second one says
	 * "Next photo, no AI" (short, so both stay on one row; it saves at once, too). A
	 * failed save shows its error here (the form stays as it was). A typed value that can't be
	 * saved (Quantity, Price, Product barcode) is named here; a tap on that, or on Save, takes you
	 * to the field (`onfault`). On touch, "Save and photograph next" saves and opens the camera for
	 * the next item (`onphotograph`, straight from the tap).
	 */
	interface Props {
		add: QuickAdd;
		onsave: () => void;
		onfault: () => void;
		onphotograph: () => void;
	}

	let { add, onsave, onfault, onphotograph }: Props = $props();

	const reading = $derived(add.ai.status === 'looking');
	const fault = $derived(add.fault && FIELD_LABELS[add.fault]);
</script>

<BottomBar class="flex flex-wrap items-center justify-end gap-md">
	<div class="min-w-0 flex-1 text-label {device.isTouch ? 'basis-full' : ''}">
		{#if fault}
			<button type="button" class="min-h-touch text-left text-late-red underline" onclick={onfault}>
				Fix the {fault} first
			</button>
		{:else if add.error}
			<p role="alert" class="text-late-red">{add.error}</p>
		{:else if !add.form.canSave}
			<p role="status" class={add.hasContent && !reading ? 'text-late-red' : 'text-ink-faded'}>
				{add.form.missingText}
			</p>
		{:else if add.draftStatus === 'saved'}
			<p role="status" class="text-ink-faded">Draft saved on this device</p>
		{:else if add.draftStatus === 'saving'}
			<p role="status" class="text-ink-faded">Saving draft…</p>
		{:else if add.draftStatus === 'failed'}
			<p role="status" class="text-late-red">Draft not saved on this device</p>
		{/if}
		{#if device.isMouse && add.form.canSave && !add.error && !fault}
			<p class="text-caption text-ink-pencil">Ctrl+Enter saves</p>
		{/if}
	</div>
	{#if device.isTouch}
		<Button variant="line" onclick={onphotograph} disabled={!add.form.canSave || add.saving}>
			<Camera size={20} aria-hidden="true" />{reading
				? 'Next photo, no AI'
				: 'Save and photograph next'}
		</Button>
	{/if}
	<Button
		variant={reading ? 'line' : 'primary'}
		onclick={onsave}
		disabled={!add.form.canSave}
		loading={add.saving}
	>
		{reading ? 'Save without AI' : 'Save'}
	</Button>
</BottomBar>
