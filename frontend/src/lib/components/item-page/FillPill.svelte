<script lang="ts">
	import { X } from 'lucide-svelte';
	import type { PillSource } from '$lib/workflows/quickAddForm.svelte';
	import { DASHED_CHIP_LOOK, FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';

	/**
	 * One value the AI offers for an empty field (spec #40, Suggest from photos): a
	 * dashed "AI: value · use" pill with an x to dismiss. The "AI" is the source chip (DESIGN.md:
	 * text, never a sparkles icon). "use" saves the value like an inline check. `line` is the
	 * item page's suggestion line (spec #183): no pill border, the value up to two lines.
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

<span
	class={line
		? 'flex min-h-touch w-full min-w-0 items-center gap-sm py-xs'
		: `${DASHED_CHIP_LOOK} max-w-full pl-sm`}
>
	<span
		class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
		>{word}</span
	>
	<span
		class="min-w-0 font-record text-typed-entry text-ink {line
			? 'line-clamp-2 flex-1 break-words'
			: 'truncate'}"
		title={value}>{value}</span
	>
	<button
		type="button"
		class="relative shrink-0 rounded-tag px-xs font-semibold text-brass-ink disabled:opacity-60 {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={onuse}
		disabled={busy}
		aria-label="Use {word} value for {label}: {value}"
	>
		· use
	</button>
	<button
		type="button"
		class="relative shrink-0 rounded-tag p-xs text-ink-pencil hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={ondismiss}
		aria-label="Dismiss {word} value for {label}"
	>
		<X size={14} />
	</button>
</span>
