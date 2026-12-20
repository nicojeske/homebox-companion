<script lang="ts">
	/** A plain spinner in Card Edge and Faded Ink (not brass: loading is not an action). */
	interface Props {
		message?: string;
		size?: 'sm' | 'md' | 'lg';
	}

	let { message = '', size = 'md' }: Props = $props();

	const sizeClasses = {
		sm: 'w-5 h-5 border-2',
		md: 'w-8 h-8 border-[3px]',
		lg: 'w-12 h-12 border-4',
	};
</script>

<div class="flex flex-col items-center justify-center gap-md font-interface" role="status">
	<div
		class="animate-spin rounded-round border-card-edge border-t-ink-faded {sizeClasses[size]}"
		aria-hidden="true"
	></div>
	{#if message}
		<p class="text-label text-ink-faded">{message}</p>
	{:else}
		<span class="sr-only">Loading</span>
	{/if}
</div>
