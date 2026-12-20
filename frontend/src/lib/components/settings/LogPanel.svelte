<script lang="ts">
	/**
	 * LogPanel - One row of the Logs drawer: a disclosure row (title, sentence, chevron) that
	 * opens onto the log viewer.
	 *
	 * Provides a consistent UI for all log sections:
	 * - Disclosure row with loading state
	 * - Action buttons (refresh, export, download, clear, fullscreen)
	 * - Error/empty state handling
	 * - Fullscreen modal support
	 */
	import type { Snippet } from 'svelte';
	import { RefreshCw, Download, Share, Trash2, Maximize2, ChevronDown } from 'lucide-svelte';
	import FullscreenPanel from '$lib/components/FullscreenPanel.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		/** Panel title */
		title: string;
		/** Optional description below the title */
		description?: string;
		/** Icon snippet for the title */
		icon: Snippet;
		/** Whether the panel is expanded */
		isExpanded: boolean;
		/** Toggle expanded state */
		onToggle: () => void;
		/** Loading state for toggle */
		isLoading?: boolean;
		/** Error message to display */
		error?: string | null;
		/** Whether content is empty */
		isEmpty?: boolean;
		/** Message to show when empty */
		emptyMessage?: string;
		/** Left side of subtitle (e.g., filename, "In-memory buffer") */
		subtitleLeft?: string;
		/** Right side of subtitle (e.g., "5 entries", "300 lines") */
		subtitleRight?: string;
		/** Fullscreen subtitle (single line format) */
		fullscreenSubtitle?: string;
		/** Content to render when expanded */
		children: Snippet;
		/** Content to render in fullscreen mode (defaults to children) */
		fullscreenContent?: Snippet;

		// Action callbacks - only shown when expanded and has content
		onRefresh?: () => void;
		refreshDisabled?: boolean;
		refreshLoading?: boolean;

		onExport?: () => void;
		exportDisabled?: boolean;

		onDownload?: () => void;
		downloadDisabled?: boolean;

		onClear?: () => void;
		clearDisabled?: boolean;

		/** Enable fullscreen support */
		hasFullscreen?: boolean;
	}

	let {
		title,
		description,
		icon,
		isExpanded,
		onToggle,
		isLoading = false,
		error = null,
		isEmpty = false,
		emptyMessage = 'No data available.',
		subtitleLeft,
		subtitleRight,
		fullscreenSubtitle,
		children,
		fullscreenContent,
		onRefresh,
		refreshDisabled = false,
		refreshLoading = false,
		onExport,
		exportDisabled = false,
		onDownload,
		downloadDisabled = false,
		onClear,
		clearDisabled = false,
		hasFullscreen = false,
	}: Props = $props();

	let isFullscreen = $state(false);

	// Show action buttons when expanded and has content (not empty, no error)
	const showActions = $derived(isExpanded && !isEmpty && !error);

	const panelId = `log-panel-${Math.random().toString(36).slice(2, 9)}`;
</script>

<!-- Reusable action buttons snippet -->
{#snippet actionButtons()}
	{#if onRefresh}
		<button
			type="button"
			class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onRefresh}
			disabled={refreshDisabled || refreshLoading}
			title="Refresh"
			aria-label="Refresh"
		>
			<RefreshCw class={refreshLoading ? 'motion-safe:animate-spin' : ''} size={20} />
		</button>
	{/if}
	{#if onDownload}
		<button
			type="button"
			class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onDownload}
			disabled={downloadDisabled}
			title="Download"
			aria-label="Download"
		>
			<Download size={20} />
		</button>
	{/if}
	{#if onExport}
		<button
			type="button"
			class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onExport}
			disabled={exportDisabled}
			title="Export"
			aria-label="Export"
		>
			<Share size={20} />
		</button>
	{/if}
	{#if onClear}
		<button
			type="button"
			class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
			onclick={onClear}
			disabled={clearDisabled}
			title="Clear"
			aria-label="Clear"
		>
			<Trash2 size={20} />
		</button>
	{/if}
{/snippet}

<li class="font-interface">
	<!-- Disclosure row -->
	<button
		type="button"
		class="flex min-h-[56px] w-full items-center gap-md rounded-control py-sm text-left transition-colors hover:text-ink disabled:cursor-wait {FOCUS_RING}"
		onclick={onToggle}
		disabled={isLoading}
		aria-expanded={isExpanded}
		aria-controls={panelId}
	>
		<span class="shrink-0 text-ink-faded" aria-hidden="true">{@render icon()}</span>
		<span class="min-w-0 flex-1">
			<span class="block text-section-tab font-bold text-ink">{title}</span>
			{#if description}
				<span class="block text-label text-ink-faded">{description}</span>
			{/if}
		</span>
		{#if isLoading}
			<span
				class="h-4 w-4 shrink-0 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
				role="status"
				aria-label="Loading"
			></span>
		{:else}
			<ChevronDown
				class="shrink-0 text-ink-pencil transition-transform {isExpanded ? 'rotate-180' : ''}"
				size={18}
			/>
		{/if}
	</button>

	<!-- Content area (when expanded) -->
	{#if isExpanded}
		<div id={panelId} class="space-y-sm pb-md">
			{#if error}
				<p
					class="rounded-control border border-late-red bg-oak-raised p-md text-label text-late-red"
				>
					{error}
				</p>
			{:else if isEmpty}
				<p
					class="rounded-control border border-dashed border-ink-pencil p-md text-center text-label text-ink-faded"
				>
					{emptyMessage}
				</p>
			{:else}
				<div class="flex items-center justify-between gap-sm">
					<div class="min-w-0 text-label text-ink-faded">
						{#if subtitleLeft}<p class="truncate">{subtitleLeft}</p>{/if}
						{#if subtitleRight}<p class="tabular-nums text-ink-pencil">{subtitleRight}</p>{/if}
					</div>
					{#if showActions}
						<div class="-mr-sm flex shrink-0 items-center">
							{@render actionButtons()}
							{#if hasFullscreen}
								<button
									type="button"
									class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
									onclick={() => (isFullscreen = true)}
									title="Full screen"
									aria-label="View full screen"
								>
									<Maximize2 size={20} />
								</button>
							{/if}
						</div>
					{/if}
				</div>
				{@render children()}
			{/if}
		</div>
	{/if}
</li>

<!-- Fullscreen Modal -->
{#if hasFullscreen}
	<FullscreenPanel
		bind:open={isFullscreen}
		{title}
		subtitle={fullscreenSubtitle}
		onclose={() => (isFullscreen = false)}
	>
		{#snippet icon()}
			<!-- Re-render the icon prop passed to LogPanel -->
			{@render icon?.()}
		{/snippet}

		{#snippet headerActions()}
			{@render actionButtons()}
		{/snippet}

		{#if fullscreenContent}
			{@render fullscreenContent()}
		{:else}
			{@render children()}
		{/if}
	</FullscreenPanel>
{/if}
