<script lang="ts">
	/**
	 * The scan frame flash (DESIGN.md, Motion > Frame flash): a 10px inset frame around the
	 * whole screen that fades out, green on success and red with two flickers on failure. Driven
	 * by `scanFeedback`; the motion utilities hide it under reduced motion.
	 */
	import { scanFeedback } from '$lib/scan/feedback.svelte';

	let flash = $derived(scanFeedback.flash);
</script>

{#if flash}
	{#key flash.seq}
		<div
			aria-hidden="true"
			data-testid="frame-flash"
			style="view-transition-name: frame-flash;"
			class="pointer-events-none fixed inset-0 z-overlay {flash.ok
				? 'shadow-flash-ok animate-frame-flash'
				: 'shadow-flash-fail animate-frame-flash-fail'}"
		></div>
	{/key}
{/if}
