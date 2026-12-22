<script lang="ts">
	import Button from './Button.svelte';
	import HeadLine from './HeadLine.svelte';
	import TagNumberText from './TagNumberText.svelte';

	/**
	 * A confirm dialog drawn as an index card: the question in the head line above the inset red
	 * rule, the consequence as a sentence, then Cancel (line) and the confirm action (primary, or
	 * Late Red text when `danger`).
	 */
	interface Props {
		open: boolean;
		title: string;
		message: string;
		confirmLabel?: string;
		cancelLabel?: string;
		/** Destructive confirm (delete): the action is drawn in Late Red instead of brass. */
		danger?: boolean;
		onConfirm: () => void;
		onCancel: () => void;
	}

	let {
		open = false,
		title,
		message,
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		danger = false,
		onConfirm,
		onCancel,
	}: Props = $props();

	const titleId = `confirm-title-${Math.random().toString(36).slice(2, 9)}`;

	function handleBackdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) {
			onCancel();
		}
	}

	// Taken before anything under the dialog (a sheet) sees it.
	function onkeydowncapture(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.stopImmediatePropagation();
			onCancel();
		}
	}
</script>

<svelte:window {onkeydowncapture} />

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="scrim-in fixed inset-0 z-dialog flex items-center justify-center bg-oak/75 p-lg"
		onclick={handleBackdropClick}
	>
		<div
			role="alertdialog"
			aria-modal="true"
			aria-labelledby={titleId}
			class="dialog-in w-full max-w-sm rounded-card border border-card-edge bg-card-stock px-lg pb-lg pt-xs font-interface text-ink shadow-toast-lift"
		>
			<HeadLine {title} id={titleId} inset={false} />
			<p class="mb-section mt-md text-body text-ink-faded"><TagNumberText text={message} /></p>
			<div class="flex gap-md">
				<Button variant="line" full onclick={onCancel}>{cancelLabel}</Button>
				<Button variant={danger ? 'danger' : 'primary'} full onclick={onConfirm}
					>{confirmLabel}</Button
				>
			</div>
		</div>
	</div>
{/if}

<style>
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
