<script lang="ts">
	/**
	 * RecoveryBanner - Prompts user to recover a crashed session
	 *
	 * Shown when a recoverable session is detected (e.g., after page reload mid-workflow).
	 * Provides options to resume the session or start fresh.
	 */
	import { RefreshCw, ImageIcon, CheckSquare, Play } from 'lucide-svelte';
	import type { SessionSummary } from '$lib/services/sessionPersistence';
	import Button from './Button.svelte';

	interface Props {
		/** Summary of the recoverable session */
		summary: SessionSummary;
		/** Callback when user chooses to resume the session */
		onResume: () => void;
		/** Callback when user chooses to dismiss and start fresh */
		onDismiss: () => void;
		/** Whether a recovery operation is in progress */
		loading?: boolean;
	}

	let { summary, onResume, onDismiss, loading = false }: Props = $props();

	// Human-readable status
	function getStatusText(status: string): string {
		switch (status) {
			case 'location':
				return 'selecting a location';
			case 'capturing':
				return 'capturing photos';
			case 'analyzing':
				return 'analyzing photos';
			case 'partial_analysis':
				return 'analyzing photos';
			case 'reviewing':
				return 'reviewing items';
			case 'confirming':
				return 'confirming items';
			case 'submitting':
				return 'submitting items';
			default:
				return 'in progress';
		}
	}
</script>

<div
	class="mb-lg rounded-card border border-l-[3px] border-card-edge border-l-brass-ink bg-card-stock font-interface text-ink shadow-card-lift"
	role="alert"
	aria-live="polite"
>
	<div class="p-lg">
		<!-- Header -->
		<div class="mb-md flex items-start gap-md">
			<div
				class="flex h-10 w-10 shrink-0 items-center justify-center rounded-round bg-brass-wash text-ink"
			>
				<RefreshCw size={20} />
			</div>

			<div class="flex-1">
				<h3 class="text-section-tab font-bold">Session recovery available</h3>
				<p class="mt-xs text-body text-ink-faded">
					You were {getStatusText(summary.status)}
					{#if summary.locationName}
						at <span class="font-bold text-ink">{summary.locationName}</span>
					{/if}
					{summary.ageText}.
				</p>
			</div>
		</div>

		<!-- Session details -->
		<div class="mb-lg flex flex-wrap gap-x-lg gap-y-sm text-label text-ink-faded">
			{#if summary.imageCount > 0}
				<div class="flex items-center gap-[6px]">
					<ImageIcon size={14} />
					<span>{summary.imageCount} photo{summary.imageCount !== 1 ? 's' : ''}</span>
				</div>
			{/if}
			{#if summary.confirmedCount > 0}
				<div class="flex items-center gap-[6px]">
					<CheckSquare size={14} />
					<span
						>{summary.confirmedCount} item{summary.confirmedCount !== 1 ? 's' : ''} confirmed</span
					>
				</div>
			{/if}
		</div>

		<div class="flex flex-col gap-sm sm:flex-row">
			<Button variant="primary" onclick={onResume} disabled={loading}>
				{#if loading}
					<div
						class="h-4 w-4 animate-spin rounded-round border-2 border-current border-t-transparent"
					></div>
					<span>Recovering...</span>
				{:else}
					<Play size={16} />
					<span>Resume session</span>
				{/if}
			</Button>
			<Button variant="text" onclick={onDismiss} disabled={loading}>
				<span>Start fresh</span>
			</Button>
		</div>
	</div>
</div>
