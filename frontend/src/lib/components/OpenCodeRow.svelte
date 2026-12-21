<script lang="ts">
	/**
	 * The "Open <code> · <what it is>" top row (spec #39, typed codes). Shown while `query` is
	 * exactly an asset ID or a check-digit-valid EAN/UPC; the lookup behind it is the scan
	 * router's, so the text says what a scan would open. Tapping it applies the scan rule; typing
	 * alone never navigates.
	 */
	import { CornerDownLeft } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { openTypedCode } from '$lib/scan/openTypedCode';
	import { peekTypedCode, typedCodeOf, type TypedCodeResult } from '$lib/scan/typedCode';

	interface Props {
		query: string;
		/** Debounce before the lookup, so typing "001-2" does not ask for every keystroke. */
		delay?: number;
		class?: string;
	}

	let { query, delay = 250, class: className = '' }: Props = $props();

	let shown = $state<{ query: string; result: TypedCodeResult } | null>(null);
	const row = $derived(shown && shown.query === query.trim() ? shown : null);

	$effect(() => {
		const q = query.trim();
		if (!typedCodeOf(q)) return;
		let current = true;
		const timer = setTimeout(() => {
			peekTypedCode(q)
				.then((result) => {
					if (current && result) shown = { query: q, result };
				})
				.catch(() => {});
		}, delay);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	});
</script>

{#if row}
	<button
		type="button"
		data-testid="open-code-row"
		onclick={() => void openTypedCode(row.query, row.result)}
		class="flex min-h-touch w-full items-center justify-between gap-md rounded-control border border-brass-ink bg-oak-raised px-md py-sm text-left font-interface text-body text-ink transition-colors hover:border-ink-pencil {FOCUS_RING} {className}"
	>
		<span class="min-w-0 truncate">{row.result.text}</span>
		<CornerDownLeft size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
	</button>
{/if}
