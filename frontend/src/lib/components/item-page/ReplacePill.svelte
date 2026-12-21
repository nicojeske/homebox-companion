<script lang="ts">
	import { X } from 'lucide-svelte';
	import { DASHED_CHIP_LOOK, FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';

	/**
	 * One replacement the AI offers for a filled field (spec #45, Photo fix): the old value struck
	 * through, the new one beside it, and "Use", which saves like an inline check. The "AI" source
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

<span class="{DASHED_CHIP_LOOK} max-w-full pl-sm">
	<span
		class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
		>AI</span
	>
	<s class="min-w-0 truncate font-record text-typed-entry text-ink-pencil" title={oldValue}
		>{oldValue}</s
	>
	<span class="min-w-0 truncate font-record text-typed-entry text-ink" title={value}>{value}</span>
	<button
		type="button"
		class="relative shrink-0 rounded-tag px-xs font-semibold text-brass-ink disabled:opacity-60 {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={onuse}
		disabled={busy}
		aria-label="Use replacement for {label}: {value}"
	>
		Use
	</button>
	<button
		type="button"
		class="relative shrink-0 rounded-tag p-xs text-ink-pencil hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={ondismiss}
		aria-label="Dismiss replacement for {label}"
	>
		<X size={14} />
	</button>
</span>
