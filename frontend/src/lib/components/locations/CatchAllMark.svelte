<script lang="ts">
	/** The inbox icon that marks a Catch-all location (spec #43): where things still need a real home. */
	import { Inbox } from 'lucide-svelte';

	interface Props {
		size?: number;
		class?: string;
	}

	let { size = 16, class: className = '' }: Props = $props();
</script>

<Inbox
	{size}
	class="shrink-0 text-brass-ink {className}"
	role="img"
	aria-label="Catch-all location"
/>
