<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import { FOCUS_RING } from './partStyles';

	/**
	 * A dialog drawn as an index card (DESIGN.md, Components > Index card): card stock on an oak
	 * scrim, the title in the head line above the inset red rule, the footer behind a ruled line.
	 */
	interface Props {
		open: boolean;
		title?: string;
		/** Compact mode: smaller width, less padding, no title bar */
		compact?: boolean;
		onclose?: () => void;
		children: Snippet;
		footer?: Snippet;
	}

	let {
		open = $bindable(),
		title = '',
		compact = false,
		onclose,
		children,
		footer,
	}: Props = $props();

	const titleId = `modal-title-${Math.random().toString(36).slice(2, 9)}`;

	function handleClose() {
		open = false;
		onclose?.();
	}

	function handleBackdropClick(e: MouseEvent) {
		if (e.target === e.currentTarget) {
			handleClose();
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			handleClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="scrim-in fixed inset-0 z-50 flex items-center justify-center bg-oak/75 p-lg"
		onclick={handleBackdropClick}
	>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby={title && !compact ? titleId : undefined}
			class="dialog-in w-full overflow-hidden rounded-card border border-card-edge bg-card-stock font-interface text-body text-ink shadow-toast-lift {compact
				? 'max-w-xs'
				: 'max-w-lg'}"
		>
			{#if title && !compact}
				<div
					class="mx-lg mt-xs flex min-h-touch items-center justify-between gap-sm border-b-[1.5px] border-red-rule"
				>
					<h3 id={titleId} class="text-section-tab font-bold">{title}</h3>
					<button
						type="button"
						class="-mr-md flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
						onclick={handleClose}
						aria-label="Close"
					>
						<X size={20} />
					</button>
				</div>
			{/if}

			<div class="relative max-h-screen overflow-y-auto {compact ? 'p-lg pr-10' : 'p-lg'}">
				{#if compact}
					<button
						type="button"
						class="absolute right-0 top-0 flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
						onclick={handleClose}
						aria-label="Close"
					>
						<X size={18} />
					</button>
				{/if}
				{@render children()}
			</div>

			{#if footer && !compact}
				<div class="flex items-center justify-end gap-md border-t border-ruled-line px-lg py-md">
					{@render footer()}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	/* Short ease-out only (DESIGN.md Motion); none under reduced motion. */
	.scrim-in {
		animation: scrim-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	.dialog-in {
		animation: dialog-in 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	@keyframes scrim-in {
		from {
			opacity: 0;
		}
	}
	@keyframes dialog-in {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.scrim-in,
		.dialog-in {
			animation: none;
		}
	}
</style>
