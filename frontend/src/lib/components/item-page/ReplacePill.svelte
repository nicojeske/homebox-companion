<script lang="ts">
	import { X } from 'lucide-svelte';
	import {
		DASHED_CHIP_LOOK,
		PILL_DISMISS,
		PILL_USE,
		PILL_USE_WORD,
	} from '$lib/components/partStyles';

	/**
	 * One replacement the AI offers for a filled field (spec #45, Photo fix): the old value struck
	 * through, the new one beside it, and "Use". Everything but the x is one button, which saves
	 * like an inline check. The "AI" source
	 * chip is text, as in `FillPill`.
	 */
	interface Props {
		/** The field's label, for the buttons' names. */
		label: string;
		oldValue: string;
		value: string;
		busy?: boolean;
		onuse: () => void;
		ondismiss: () => void;
	}

	let { label, oldValue, value, busy = false, onuse, ondismiss }: Props = $props();
</script>

<span class="{DASHED_CHIP_LOOK} max-w-full">
	<button
		type="button"
		class="{PILL_USE} flex-wrap pl-sm"
		onclick={onuse}
		disabled={busy}
		aria-label="Use replacement for {label}: {value}"
	>
		<span
			class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
			>AI</span
		>
		<s class="min-w-0 break-words font-record text-typed-entry text-ink-pencil">{oldValue}</s>
		<span class="min-w-0 break-words font-record text-typed-entry text-ink">{value}</span>
		<span class={PILL_USE_WORD}>Use</span>
	</button>
	<button
		type="button"
		class={PILL_DISMISS}
		onclick={ondismiss}
		aria-label="Dismiss replacement for {label}"
	>
		<X size={14} />
	</button>
</span>
