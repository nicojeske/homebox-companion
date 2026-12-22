<script lang="ts">
	/**
	 * FullscreenPanel - A full-viewport overlay for expanded content viewing.
	 *
	 * Unlike Modal (centered dialog), this fills the entire screen with
	 * a scrollable content area. Used for log viewers, prompt previews, etc.
	 *
	 * Features:
	 * - Escape key to close
	 * - Header with title, subtitle, and action buttons (`closeButton={false}`: no X, when the
	 *   header actions already have the way out)
	 * - `footer`: a bar that stays at the bottom edge; toasts keep clear of it (`--panel-foot-height`)
	 * - `contentKey`: the content starts afresh, scrolled to the top, when it changes
	 * - Scrollable content with bottom padding for mobile nav
	 */
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import { publishHeight } from '$lib/utils/publishHeight';
	import { FOCUS_RING } from './partStyles';

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		onclose: () => void;
		/** Icon snippet rendered before the title */
		icon?: Snippet;
		/** Action buttons rendered in the header (right side) */
		headerActions?: Snippet;
		/** The X in the header (default); Escape calls `onclose` either way. */
		closeButton?: boolean;
		/** Buttons in a bar at the bottom edge */
		footer?: Snippet;
		/** What the content is about: a new value draws it anew */
		contentKey?: unknown;
		children: Snippet;
	}

	let {
		open = $bindable(),
		title,
		subtitle,
		onclose,
		icon,
		headerActions,
		closeButton = true,
		footer,
		contentKey,
		children,
	}: Props = $props();

	let foot = $state<HTMLElement | null>(null);
	$effect(() => (foot ? publishHeight(foot, '--panel-foot-height') : undefined));

	function handleClose() {
		open = false;
		onclose();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			handleClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-modal flex flex-col bg-oak font-interface text-ink"
		role="dialog"
		aria-modal="true"
		aria-label={title}
	>
		<!-- Header: like the phone header, a Card Edge hairline below -->
		<div class="pt-safe shrink-0 border-b border-card-edge bg-oak">
			<div class="flex min-h-14 items-center gap-md px-lg py-sm">
				{#if icon}
					<span class="shrink-0 text-ink-faded">{@render icon()}</span>
				{/if}
				<div class="min-w-0 flex-1">
					<h2 class="truncate text-section-tab text-ink">{title}</h2>
					{#if subtitle}
						<p class="truncate text-label text-ink-faded">{subtitle}</p>
					{/if}
				</div>
				<div class="flex shrink-0 items-center gap-xs">
					{#if headerActions}
						{@render headerActions()}
					{/if}
					{#if closeButton}
						<button
							type="button"
							class="flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
							onclick={handleClose}
							title="Close (Escape)"
							aria-label="Close"
						>
							<X size={20} />
						</button>
					{/if}
				</div>
			</div>
		</div>

		<!-- Content -->
		{#key contentKey}
			<div class="flex-1 overflow-auto p-lg pb-isolate">
				{@render children()}
			</div>
		{/key}

		{#if footer}
			<div bind:this={foot} class="pb-safe shrink-0 border-t border-card-edge bg-oak-raised">
				<div class="px-lg py-sm">{@render footer()}</div>
			</div>
		{/if}
	</div>
{/if}
