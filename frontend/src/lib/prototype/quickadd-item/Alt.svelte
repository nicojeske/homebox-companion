<script lang="ts">
	// PROTOTYPE: source chip + the one-tap replacement a later source offers ("AI: …").
	import { qa, SOURCE_LABEL, type FieldKey } from './state.svelte';
	let { k, chip = true }: { k: FieldKey; chip?: boolean } = $props();
	const fld = $derived(qa.f[k]);
	const tone: Record<string, string> = { ai: 'text-fuchsia-300', lookup: 'text-sky-300', scan: 'text-success-500', print: 'text-success-500', you: 'text-neutral-500' };
</script>

{#if chip && fld.source && fld.source !== 'you'}
	<span class="text-xxs uppercase tracking-wide {tone[fld.source] ?? 'text-neutral-500'}">{SOURCE_LABEL[fld.source]}</span>
{/if}
{#if fld.alt}
	<span class="mt-1 flex items-center gap-1 text-caption">
		<button class="rounded-full border border-dashed border-fuchsia-400/60 px-2 py-0.5 text-left text-fuchsia-200 hover:bg-fuchsia-500/10" onclick={() => qa.acceptAlt(k)}>
			{SOURCE_LABEL[fld.alt.source]}: {fld.alt.value} <span class="text-fuchsia-400">· use</span>
		</button>
		<button class="px-1 text-neutral-500" onclick={() => qa.dropAlt(k)} aria-label="Dismiss">×</button>
	</span>
{/if}
