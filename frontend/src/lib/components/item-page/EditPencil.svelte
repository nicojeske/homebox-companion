<script lang="ts">
	import { Pencil } from 'lucide-svelte';
	import { device } from '$lib/stores/device.svelte';

	/**
	 * The pencil on a line that edits in place (spec #40, item page): hidden until hover or focus
	 * of its `group` button with a mouse, faint on touch (no hover to reveal it).
	 */
	let { class: className = '' }: { class?: string } = $props();
</script>

<Pencil
	size={14}
	aria-hidden="true"
	class="shrink-0 text-ink-pencil transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 {device.isMouse
		? 'opacity-0'
		: 'opacity-60'} {className}"
/>
