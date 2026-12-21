<script lang="ts">
	/**
	 * The text button on a list's header that starts or widens a selection: Select, Select all,
	 * Clear all (DESIGN.md, Selection). Search and the location page's grid both use it.
	 */
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		label: string;
		onclick: () => void;
		disabled?: boolean;
	}

	let { label, onclick, disabled = false }: Props = $props();
</script>

<button
	type="button"
	{onclick}
	{disabled}
	class="min-h-touch rounded-control px-sm font-interface text-section-tab text-brass-ink disabled:opacity-50 {FOCUS_RING}"
>
	{label}
</button>
