<script lang="ts">
	import BottomBar from '$lib/components/BottomBar.svelte';
	import Button from '$lib/components/Button.svelte';
	import { device } from '$lib/stores/device.svelte';
	import type { QuickAdd } from '$lib/workflows/quickAdd.svelte';

	/**
	 * The save bar (spec #42), in the shared `BottomBar`: the draft's real state ("Saving draft…", "Draft saved on this
	 * device", or that it could not be kept) and Save. While Name or Location is missing, Save is disabled and the bar names what, in red
	 * once something was entered; a
	 * failed save shows its error here (the form stays as it was).
	 */
	let { add, onsave }: { add: QuickAdd; onsave: () => void } = $props();
</script>

<BottomBar class="flex items-center gap-md">
	<div class="min-w-0 flex-1 text-label">
		{#if add.error}
			<p role="alert" class="text-late-red">{add.error}</p>
		{:else if !add.form.canSave}
			<p role="status" class={add.hasContent ? 'text-late-red' : 'text-ink-faded'}>
				{add.form.missingText}
			</p>
		{:else if add.draftStatus === 'saved'}
			<p role="status" class="text-ink-faded">Draft saved on this device</p>
		{:else if add.draftStatus === 'saving'}
			<p role="status" class="text-ink-faded">Saving draft…</p>
		{:else if add.draftStatus === 'failed'}
			<p role="status" class="text-late-red">Draft not saved on this device</p>
		{/if}
		{#if device.isMouse && add.form.canSave && !add.error}
			<p class="text-caption text-ink-pencil">Ctrl+Enter saves</p>
		{/if}
	</div>
	<Button variant="primary" onclick={onsave} disabled={!add.form.canSave} loading={add.saving}>
		Save
	</Button>
</BottomBar>
