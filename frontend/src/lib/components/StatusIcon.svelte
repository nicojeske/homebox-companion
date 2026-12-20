<script lang="ts">
	/**
	 * StatusIcon - Shared status indicator component
	 *
	 * Shows spinner, checkmark, warning, or error based on status.
	 * Used for both AI analysis progress and submission progress.
	 */
	import { Check, TriangleAlert, X } from 'lucide-svelte';

	type Status =
		| 'pending'
		| 'processing'
		| 'creating'
		| 'analyzing'
		| 'success'
		| 'partial_success'
		| 'failed';

	interface Props {
		status: Status;
		/** Size variant */
		size?: 'sm' | 'md';
	}

	let { status, size = 'md' }: Props = $props();

	// Normalize processing states
	let isSpinning = $derived(
		status === 'processing' || status === 'creating' || status === 'analyzing'
	);
	let isSuccess = $derived(status === 'success');
	let isWarning = $derived(status === 'partial_success');
	let isFailed = $derived(status === 'failed');
	let isPending = $derived(status === 'pending');

	// Size classes
	let containerSize = $derived(size === 'sm' ? 'w-8 h-8' : 'w-10 h-10');
	let iconSize = $derived(size === 'sm' ? 16 : 22);
	let spinnerSize = $derived(size === 'sm' ? 'w-4 h-4' : 'w-6 h-6');
</script>

{#if isSpinning}
	<div class="{containerSize} flex items-center justify-center">
		<div
			class="{spinnerSize} animate-spin rounded-round border-2 border-card-edge border-t-brass-ink"
		></div>
	</div>
{:else if isSuccess}
	<div class="{containerSize} flex items-center justify-center rounded-round bg-ok-green">
		<Check class="text-card-stock" size={iconSize} strokeWidth={2.5} />
	</div>
{:else if isWarning}
	<div
		class="{containerSize} flex items-center justify-center rounded-round bg-brass-wash"
		title="Completed with warnings"
	>
		<TriangleAlert class="text-ink" size={iconSize} />
	</div>
{:else if isFailed}
	<div class="{containerSize} flex items-center justify-center rounded-round bg-late-red">
		<X class="text-card-stock" size={iconSize} strokeWidth={2.5} />
	</div>
{:else if isPending}
	<!-- Pending: show nothing or subtle indicator -->
	<div class="{containerSize} flex items-center justify-center">
		<div class="{spinnerSize} rounded-round bg-ruled-line"></div>
	</div>
{/if}
