<script lang="ts">
	/**
	 * ApprovalModal - Modal for batch approval of pending actions
	 *
	 * Displays all pending approvals in a clean, scannable list with
	 * individual and bulk approve/reject actions.
	 * Supports expanding items to view details or edit parameters.
	 */
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { X } from 'lucide-svelte';
	import type { PendingApproval } from '../api/chat';
	import { chatStore } from '../stores/chat.svelte';
	import { showToast } from '../stores/ui.svelte';
	import Button from './Button.svelte';
	import ApprovalItemPanel from './ApprovalItemPanel.svelte';
	import { FOCUS_RING } from './partStyles';

	const titleId = `approval-title-${Math.random().toString(36).slice(2, 9)}`;

	interface Props {
		open: boolean;
		approvals: PendingApproval[];
		onclose?: () => void;
	}

	let { open = $bindable(), approvals, onclose }: Props = $props();

	let processingIds = new SvelteSet<string>();
	let now = $state(Date.now());

	// Accordion state: track which approval is currently expanded (null = all collapsed)
	let expandedApprovalId = $state<string | null>(null);

	// Handler for when a panel wants to toggle its expanded state
	function handleToggleExpand(approvalId: string) {
		if (expandedApprovalId === approvalId) {
			// Collapse if already expanded
			expandedApprovalId = null;
		} else {
			// Expand this one, which implicitly collapses any other
			expandedApprovalId = approvalId;
		}
	}

	// Store user modifications for each approval (used by Approve All)
	let userModifications = new SvelteMap<string, Record<string, unknown> | undefined>();

	// Handler for when a panel's modified params change
	function handleParamsChange(
		approvalId: string,
		modifiedParams: Record<string, unknown> | undefined
	) {
		if (modifiedParams) {
			userModifications.set(approvalId, modifiedParams);
		} else {
			userModifications.delete(approvalId);
		}
	}

	// Live countdown timer
	$effect(() => {
		if (!open || approvals.length === 0) return;

		const interval = setInterval(() => {
			now = Date.now();
		}, 1000);

		return () => clearInterval(interval);
	});

	function handleClose() {
		open = false;
		// Clear user modifications when closing
		userModifications.clear();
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

	// Get earliest expiry time for header countdown
	const earliestExpiry = $derived.by(() => {
		const validExpiries = approvals
			.filter((a) => a.expires_at && !a.is_expired)
			.map((a) => new Date(a.expires_at!).getTime());
		if (validExpiries.length === 0) return null;
		return Math.min(...validExpiries);
	});

	const countdownSeconds = $derived.by(() => {
		if (!earliestExpiry) return null;
		return Math.max(0, Math.floor((earliestExpiry - now) / 1000));
	});

	function addProcessingId(id: string) {
		processingIds.add(id);
	}

	function removeProcessingId(id: string) {
		processingIds.delete(id);
	}

	async function handleApprove(approvalId: string, modifiedParams?: Record<string, unknown>) {
		addProcessingId(approvalId);
		// Collapse the item when approved
		if (expandedApprovalId === approvalId) {
			expandedApprovalId = null;
		}
		try {
			await chatStore.approveAction(approvalId, modifiedParams);
		} finally {
			removeProcessingId(approvalId);
			userModifications.delete(approvalId);
		}
	}

	async function handleReject(approvalId: string) {
		addProcessingId(approvalId);
		try {
			await chatStore.rejectAction(approvalId);
		} finally {
			removeProcessingId(approvalId);
		}
	}

	async function handleApproveAll() {
		// Approve all items, using any user modifications that have been made.
		// Capture IDs upfront since approvals array mutates as items are processed.
		const ids = approvals.map((a) => a.id);
		ids.forEach((id) => processingIds.add(id));

		// Collapse any expanded panel when approving all
		expandedApprovalId = null;

		// Process each item individually to handle partial failures gracefully
		for (const id of ids) {
			try {
				// Use stored user modifications if available
				const modifiedParams = userModifications.get(id);
				await chatStore.approveAction(id, modifiedParams);
			} catch {
				// Error is already captured in chatStore.error - continue with remaining items
			} finally {
				processingIds.delete(id);
				userModifications.delete(id);
			}
		}
	}

	async function handleRejectAll() {
		// Capture IDs upfront since approvals array mutates as items are processed.
		const ids = approvals.map((a) => a.id);
		ids.forEach((id) => processingIds.add(id));

		// Process each item individually to handle partial failures gracefully
		for (const id of ids) {
			try {
				await chatStore.rejectAction(id);
			} catch {
				// Error is already captured in chatStore.error - continue with remaining items
			} finally {
				processingIds.delete(id);
			}
		}
	}

	const isProcessingAny = $derived(processingIds.size > 0);

	// Check if any approvals remain - close modal with small delay for visual feedback
	$effect(() => {
		if (open && approvals.length === 0 && !isProcessingAny) {
			const timeout = setTimeout(() => {
				handleClose();
			}, 300);
			return () => clearTimeout(timeout);
		}
	});

	// Handle approval expiration - show toast, clear approvals, and close modal when countdown reaches 0
	$effect(() => {
		if (open && countdownSeconds === 0 && approvals.length > 0) {
			showToast('Pending actions have expired', 'warning');
			chatStore.clearExpiredApprovals();
			handleClose();
		}
	});
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open && approvals.length > 0}
	<!-- An index card dialog on the oak scrim, like Modal.svelte, with the countdown in the head line -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="scrim-in fixed inset-0 z-50 flex items-center justify-center bg-oak/75 p-lg"
		onclick={handleBackdropClick}
	>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			class="dialog-in flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-card border border-card-edge bg-card-stock font-interface text-body text-ink shadow-toast-lift"
		>
			<!-- Head line over the red rule -->
			<div
				class="mx-lg mt-xs flex min-h-touch shrink-0 items-center gap-sm border-b-[1.5px] border-red-rule"
			>
				<div class="min-w-0 flex-1 py-sm">
					<h3 id={titleId} class="text-section-tab font-bold">
						{approvals.length}
						{approvals.length === 1 ? 'action needs' : 'actions need'} your approval
					</h3>
					{#if countdownSeconds !== null}
						<p class="text-label tabular-nums text-ink-faded">
							Expires in {countdownSeconds}s
						</p>
					{/if}
				</div>
				<button
					type="button"
					class="-mr-md flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
					onclick={handleClose}
					aria-label="Close"
				>
					<X size={20} />
				</button>
			</div>

			<!-- Approval List -->
			<ul class="min-h-0 flex-1 divide-y divide-ruled-line overflow-y-auto">
				{#each approvals as approval (approval.id)}
					<li>
						<ApprovalItemPanel
							{approval}
							isProcessing={processingIds.has(approval.id)}
							onApprove={handleApprove}
							onReject={handleReject}
							expanded={expandedApprovalId === approval.id}
							onToggleExpand={() => handleToggleExpand(approval.id)}
							onParamsChange={handleParamsChange}
						/>
					</li>
				{/each}
			</ul>

			<!-- Footer with Bulk Actions -->
			<div class="flex shrink-0 items-center gap-md border-t border-ruled-line px-lg py-md">
				<div class="flex-1">
					<Button
						variant="line"
						full
						disabled={isProcessingAny}
						loading={isProcessingAny}
						onclick={handleRejectAll}
					>
						Reject all
					</Button>
				</div>
				<div class="flex-1">
					<Button
						variant="primary"
						full
						disabled={isProcessingAny}
						loading={isProcessingAny}
						onclick={handleApproveAll}
					>
						Approve all
					</Button>
				</div>
			</div>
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
