<script lang="ts">
	/**
	 * The Keep summary (spec #45): what keeping this one will do, in words, before anything is
	 * written. With several Tagged items it asks which asset ID stays. The confirm button hands the
	 * plan to the host (`onconfirm`); the write itself is the Keep write's (#158).
	 */
	import Button from '$lib/components/Button.svelte';
	import { keepSummary } from '$lib/cleanup/keepSummary';
	import type { KeepPlan } from '$lib/cleanup/keepPlan';

	interface Props {
		plan: KeepPlan;
		names: Record<string, string>;
		/** The asset ID that stays, once chosen. */
		onchooseasset: (itemId: string) => void;
		onconfirm?: (plan: KeepPlan) => void;
		oncancel: () => void;
		busy?: boolean;
	}

	let { plan, names, onchooseasset, onconfirm, oncancel, busy = false }: Props = $props();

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
	<p>{summary.remove}</p>
	<div class="flex flex-wrap items-center gap-gutter">
		<Button
			variant="danger"
			size="sm"
			disabled={busy || asset.status === 'choose' || !onconfirm}
			onclick={() => onconfirm?.(plan)}
		>
			Delete {deleted.join(' and ')}
		</Button>
		<Button variant="text" size="sm" onclick={oncancel}>Cancel</Button>
	</div>
</section>
