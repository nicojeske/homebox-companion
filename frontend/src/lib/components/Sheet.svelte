<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { device } from '$lib/stores/device.svelte';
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
		children: Snippet;
	}

	let { open = $bindable(), title, onclose, children }: Props = $props();

	const titleId = `sheet-title-${Math.random().toString(36).slice(2, 9)}`;
	let panel = $state<HTMLDivElement | null>(null);

	function close(): void {
		open = false;
		onclose?.();
	}

	function handleKeydown(e: KeyboardEvent): void {
		if (open && e.key === 'Escape') {
			e.preventDefault();
			close();
		}
	}

	// Focus the first field when the sheet opens; a choice of chips in a fieldset (the Gone
	// sheet's Reason) is a field too.
	$effect(() => {
		if (open) {
			void tick().then(() =>
				panel?.querySelector<HTMLElement>('input, select, textarea, fieldset button')?.focus()
			);
		}
	});
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-modal flex {device.isWide
			? 'items-center justify-center p-lg'
			: 'items-end'}"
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
			class="sheet-in relative w-full overflow-hidden border border-card-edge bg-card-stock font-interface text-body text-ink shadow-toast-lift {device.isWide
				? 'max-w-lg rounded-card'
				: 'pb-safe mx-auto max-w-xl rounded-section-tab border-b-0'}"
		>
			<HeadLine {title} id={titleId} level={3} onclose={close} />
			<div class="max-h-[80vh] overflow-y-auto p-lg">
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
