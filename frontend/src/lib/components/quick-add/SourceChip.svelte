<script lang="ts">
	import type { FieldSource } from '$lib/workflows/quickAddForm.svelte';
	import { SOURCE_LABELS } from './sourceLabels';

	/**
	 * The small chip a filled field carries when something other than typing filled it (spec #42).
	 * Text only, in the look of the AI label inside `FillPill`; a typed field has none.
	 */
	let { source }: { source: FieldSource } = $props();
</script>

<span
	data-testid="source-chip"
	class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-xs py-hairline text-caption font-semibold text-ink"
	>{SOURCE_LABELS[source]}</span
>
