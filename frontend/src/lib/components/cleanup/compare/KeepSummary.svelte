<script lang="ts">
	/**
	 * The Keep summary (spec #45): what keeping this one will do, in words, before anything is
	 * written. With several Tagged items it asks which asset ID stays. The confirm button runs the keep
	 * (`onconfirm`; no Undo); a step that failed is named with Retry, which resumes after the steps
	 * already done.
	 */
	import Button from '$lib/components/Button.svelte';
	import { keepSummary } from '$lib/cleanup/keepSummary';
	import type { KeepPlan } from '$lib/cleanup/keepPlan';
	import type { KeepStep } from '$lib/api/cleanup';

	const STEP_WORDS: Record<KeepStep, string> = {
		attachments: 'copying the attachments',
		asset_ids: 'freeing the asset IDs',
		write: 'writing the kept item',
		children: 'moving what is inside the others',
		delete: 'deleting the others',
	};

	interface Props {
		plan: KeepPlan;
		names: Record<string, string>;
		/** The asset ID that stays, once chosen. */
		onchooseasset: (itemId: string) => void;
		onconfirm?: (plan: KeepPlan) => void;
		oncancel: () => void;
		busy?: boolean;
		/** The step the last attempt stopped at; the button then reads Retry. */
		failure?: { step: KeepStep; detail: string } | null;
	}

	let {
		plan,
		names,
		onchooseasset,
		onconfirm,
		oncancel,
		busy = false,
		failure = null,
	}: Props = $props();

	const summary = $derived(keepSummary(plan, names));
	const asset = $derived(plan.assetId);
	const deleted = $derived(plan.deleteIds.map((id) => names[id] ?? 'another item'));
</script>

<section
	class="flex flex-col gap-sm rounded-card border border-dashed border-ink-pencil bg-card-stock p-gutter font-interface text-body text-ink"
	aria-label="Keep summary"
>
	<p><b>{summary.keep}</b></p>
	{#each summary.lines as line (line)}
		<p>{line}</p>
	{/each}
	{#if asset.status === 'choose'}
		<fieldset class="flex flex-col gap-xs">
			<legend class="text-label text-ink-faded">
				{asset.options.length} items are tagged. Which asset ID stays? The other tags become spare asset
				tags.
			</legend>
			<div class="flex flex-wrap gap-sm">
				{#each asset.options as option (option.itemId)}
					<Button variant="line" size="sm" onclick={() => onchooseasset(option.itemId)}
						>{option.assetId}</Button
					>
				{/each}
			</div>
		</fieldset>
	{/if}
	<p>{summary.remove} <span class="text-label text-ink-faded">No undo.</span></p>
	{#if failure}
		<p class="text-label text-late-red" role="alert">
			Stopped while {STEP_WORDS[failure.step]}: {failure.detail || 'it did not work'}. Nothing was
			deleted
			{failure.step === 'delete' ? 'after that' : 'yet'}; Retry picks up where it stopped.
		</p>
	{/if}
	<div class="flex flex-wrap items-center gap-gutter">
		<Button
			variant="danger"
			size="sm"
			disabled={busy || asset.status === 'choose' || !onconfirm}
			onclick={() => onconfirm?.(plan)}
		>
			{failure ? 'Retry' : `Delete ${deleted.join(' and ')}`}
		</Button>
		<Button variant="text" size="sm" onclick={oncancel}>Cancel</Button>
	</div>
</section>
