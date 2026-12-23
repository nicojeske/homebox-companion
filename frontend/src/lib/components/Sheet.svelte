<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { device } from '$lib/stores/device.svelte';
	import { publishHeight } from '$lib/utils/publishHeight';
	import HeadLine from './HeadLine.svelte';

	/**
	 * A sheet drawn as an index card (DESIGN.md, Components > Index card and Result sheet): a
	 * bottom sheet on the phone layout, a centred dialog from 1024px. Card stock on an oak scrim,
	 * the title in the head line, Esc / the scrim / × close it. Standalone: the Lend sheet, the
	 * Gone sheet and the bulk actions are built on it.
	 */
	interface Props {
		open: boolean;
		title: string;
		onclose?: () => void;
		/** Focus the sheet itself on opening, not its first field (no on-screen keyboard). */
		focusSheet?: boolean;
		/** On the phone, keep one height while the content changes, above the on-screen keyboard. */
		fixedHeight?: boolean;
		/** What was chosen is being written: the sheet cannot be closed. */
		busy?: boolean;
		children: Snippet;
	}

	let {
		open = $bindable(),
		title,
		onclose,
		focusSheet = false,
		fixedHeight = false,
		busy = false,
		children,
	}: Props = $props();

	const titleId = `sheet-title-${Math.random().toString(36).slice(2, 9)}`;
	let panel = $state<HTMLDivElement | null>(null);
	const fixed = $derived(fixedHeight && !device.isWide);
	// The part of the window the on-screen keyboard leaves visible; null while nothing covers it.
	let visible = $state<{ top: number; bottom: number } | null>(null);

	function close(): void {
		if (busy) return;
		open = false;
		onclose?.();
	}

	function handleKeydown(e: KeyboardEvent): void {
		if (open && e.key === 'Escape') {
			e.preventDefault();
			close();
		}
	}

	// The keyboard lies over the page without resizing it: follow the visual viewport.
	$effect(() => {
		const viewport = window.visualViewport;
		if (!open || !fixed || !viewport) return;
		const measure = () => {
			// Pinch zoom shrinks the visual viewport too; the sheet stays as it is then.
			visible =
				viewport.scale > 1
					? null
					: {
							top: viewport.offsetTop,
							bottom: Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop),
						};
		};
		measure();
		viewport.addEventListener('resize', measure);
		viewport.addEventListener('scroll', measure);
		return () => {
			viewport.removeEventListener('resize', measure);
			viewport.removeEventListener('scroll', measure);
			visible = null;
		};
	});

	// Phone: the toasts stay above the sheet (Toast.svelte).
	$effect(() =>
		panel && !device.isWide
			? publishHeight(panel, '--sheet-height', visible?.bottom ?? 0)
			: undefined
	);

	// Focus the first field when the sheet opens; a choice of chips in a fieldset (the Gone
	// sheet's Reason) is a field too.
	$effect(() => {
		if (open) {
			void tick().then(() => {
				if (focusSheet) panel?.focus();
				else panel?.querySelector<HTMLElement>('input, select, textarea, fieldset button')?.focus();
			});
		}
	});
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-modal flex {device.isWide
			? 'items-center justify-center p-lg'
			: 'items-end'}"
		style:top={visible ? `${visible.top}px` : undefined}
		style:bottom={visible ? `${visible.bottom}px` : undefined}
	>
		<button
			type="button"
			class="scrim-in absolute inset-0 h-full w-full cursor-default bg-oak/75"
			aria-label="Close"
			tabindex="-1"
			onclick={close}
		></button>
		<div
			bind:this={panel}
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			tabindex="-1"
			class="sheet-in relative w-full focus:outline-none {fixed
				? 'flex max-h-full flex-col'
				: ''} overflow-hidden border border-card-edge bg-card-stock font-interface text-body text-ink shadow-toast-lift {device.isWide
				? 'max-w-lg rounded-card'
				: 'pb-safe mx-auto max-w-xl rounded-section-tab border-b-0'}"
		>
			<HeadLine {title} id={titleId} level={3} onclose={close} />
			<div class="{fixed ? 'h-[80vh] min-h-0' : 'max-h-[80vh]'} overflow-y-auto p-lg">
				{@render children()}
			</div>
		</div>
	</div>
{/if}

<style>
	/* Short ease-out only (DESIGN.md Motion); none under reduced motion. */
	.scrim-in {
		animation: scrim-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	.sheet-in {
		animation: sheet-in 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	@keyframes scrim-in {
		from {
			opacity: 0;
		}
	}
	@keyframes sheet-in {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.scrim-in,
		.sheet-in {
			animation: none;
		}
	}
</style>
