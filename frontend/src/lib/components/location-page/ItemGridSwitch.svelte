<script lang="ts">
	/** An on/off switch above the items grid (Include sub-locations). */
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		label: string;
		checked: boolean;
		onchange: (on: boolean) => void;
	}

	let { label, checked, onchange }: Props = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	onclick={() => onchange(!checked)}
	class="inline-flex min-h-touch items-center gap-sm rounded-control text-left text-body text-ink {FOCUS_RING}"
>
	<span
		aria-hidden="true"
		class="relative inline-block h-6 w-10 shrink-0 rounded-full border border-card-edge {checked
			? 'bg-brass-fill'
			: 'bg-oak-raised'}"
	>
		<span
			class="absolute top-1 h-4 w-4 rounded-full bg-ink transition-all {checked
				? 'left-5'
				: 'left-1'}"
		></span>
	</span>
	{label}
</button>
