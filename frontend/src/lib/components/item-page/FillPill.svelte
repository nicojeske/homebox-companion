<script lang="ts">
	import { X } from 'lucide-svelte';
	import type { PillSource } from '$lib/workflows/quickAddForm.svelte';
	import {
		DASHED_CHIP_LOOK,
		PILL_DISMISS,
		PILL_USE,
		PILL_USE_WORD,
	} from '$lib/components/partStyles';

	/**
	 * One value the AI offers for an empty field (spec #40, Suggest from photos): a
	 * dashed "AI: value · use" pill with an x to dismiss. The "AI" is the source chip (DESIGN.md:
	 * text, never a sparkles icon). Everything but the x is one button, which saves the value like an
	 * inline check. A long value wraps, so it can be told apart from the field's own. `line` is the item page's suggestion line (spec #183): no pill border, the
	 * value up to two lines.
	 */
	interface Props {
		/** The field's label, for the buttons' names. */
		label: string;
		value: string;
		busy?: boolean;
		/** Whose answer it is: the AI's by default, a barcode lookup's (Quick-add). */
		source?: PillSource;
		/** Fill its own ruled line instead of being a chip. */
		line?: boolean;
		onuse: () => void;
		ondismiss: () => void;
	}

	let {
		label,
		value,
		busy = false,
		source = 'ai',
		line = false,
		onuse,
		ondismiss,
	}: Props = $props();

	const WORDS: Record<PillSource, string> = { ai: 'AI', lookup: 'Lookup' };
	const word = $derived(WORDS[source]);
</script>

<span class={line ? 'flex w-full min-w-0 items-center gap-xs' : `${DASHED_CHIP_LOOK} max-w-full`}>
	<button
		type="button"
		class="{PILL_USE} {line ? 'flex-1' : 'pl-sm'}"
		onclick={onuse}
		disabled={busy}
		aria-label="Use {word} value for {label}: {value}"
	>
		<span
			class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
			>{word}</span
		>
		<span
			class="min-w-0 font-record text-typed-entry text-ink {line
				? 'line-clamp-2 flex-1 break-words'
				: 'break-words'}"
			title={value}>{value}</span
		>
		<span class={PILL_USE_WORD}>· use</span>
	</button>
	<button
		type="button"
		class={PILL_DISMISS}
		onclick={ondismiss}
		aria-label="Dismiss {word} value for {label}"
	>
		<X size={14} />
	</button>
</span>
