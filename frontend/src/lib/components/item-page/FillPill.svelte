<script lang="ts">
	import { X } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';

	/**
	 * One value the AI offers for an empty field (spec #40, Fill empty fields from photos): a
	 * dashed "AI: value · use" pill with an x to dismiss. The "AI" is the source chip (DESIGN.md:
	 * text, never a sparkles icon). Sits next to the field's "+" chip; "use" saves the value like
	 * an inline check.
	 */
	interface Props {
		/** The field's label, for the buttons' names. */
		label: string;
		value: string;
		busy?: boolean;
		onuse: () => void;
		ondismiss: () => void;
	}

	let { label, value, busy = false, onuse, ondismiss }: Props = $props();
</script>

<span
	class="inline-flex min-h-9 max-w-full items-center gap-xs rounded-control border border-dashed border-ink-pencil pl-sm text-label text-ink-faded"
>
	<span
		class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
		>AI</span
	>
	<span class="min-w-0 truncate font-record text-typed-entry text-ink" title={value}>{value}</span>
	<button
		type="button"
		class="relative shrink-0 rounded-tag px-xs font-semibold text-brass-ink disabled:opacity-60 {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={onuse}
		disabled={busy}
		aria-label="Use AI value for {label}: {value}"
	>
		· use
	</button>
	<button
		type="button"
		class="relative shrink-0 rounded-tag p-xs text-ink-pencil hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={ondismiss}
		aria-label="Dismiss AI value for {label}"
	>
		<X size={14} />
	</button>
</span>
