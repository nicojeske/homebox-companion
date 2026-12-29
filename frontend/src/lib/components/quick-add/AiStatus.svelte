<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import type { FieldsSession } from './fieldsSession';

	/**
	 * What the photo AI is doing, under the photos. While it reads them or asks with the note: the
	 * seconds and Cancel (the form stays as it was). After a failure: why, and Retry (`onretry`).
	 * While a photo was never read (cancelled, left or reloaded mid-run): "Read the photos".
	 */
	let { ai, onretry }: { ai: FieldsSession['ai']; onretry: () => void } = $props();

	let now = $state(Date.now());
	$effect(() => {
		if (ai.startedAt === null) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});
	const seconds = $derived(
		ai.startedAt === null ? null : Math.max(0, Math.floor((now - ai.startedAt) / 1000))
	);
</script>

{#if ai.statusText}
	<div class="flex items-center gap-sm">
		<p
			role="status"
			data-testid="ai-status"
			class="min-w-0 flex-1 text-label {ai.status === 'unavailable'
				? 'text-ink-faded'
				: 'text-ink'}"
		>
			{ai.statusText}
		</p>
		<!-- Outside the status line: a screen reader would read out every second. -->
		{#if seconds !== null}
			<span
				data-testid="ai-seconds"
				class="shrink-0 whitespace-nowrap text-label tabular-nums text-ink-faded">{seconds} s</span
			>
			<Button variant="text" size="sm" onclick={() => ai.cancel()}>Cancel</Button>
		{/if}
		{#if ai.canRetry}
			<Button variant="line" size="sm" onclick={onretry}>Retry</Button>
		{/if}
	</div>
{/if}
{#if ai.unread && !ai.canRetry}
	<Button variant="line" full onclick={() => void ai.readPhotos()}>Read the photos</Button>
{/if}
