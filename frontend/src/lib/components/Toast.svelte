<script lang="ts">
	import { uiStore, dismissToast, TOAST_DURATION_MS } from '$lib/stores/ui.svelte';
	import { Info, CheckCircle, TriangleAlert, XCircle, Download, X } from 'lucide-svelte';
	import TagNumberText from './TagNumberText.svelte';

	// Derive toasts from store for reactive template usage
	let toasts = $derived(uiStore.toasts);

	// The cream toast (DESIGN.md: ink fill, oak text, toast lift). Every type looks the same;
	// the icon and the words carry the type (The Words Carry It Rule).
	// On the phone they stay clear of an open sheet: above it, with room for two of three lines under the top edge.
</script>

<!-- aria-live region for screen readers -->
<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
	{#each toasts as toast (toast.id)}
		{#if !toast.exiting}
			{toast.type}: {toast.message}
		{/if}
	{/each}
</div>

{#if toasts.length > 0}
	<div
		class="bottom-nav-offset pointer-events-none fixed inset-x-md z-overlay mb-md flex flex-col gap-sm md:left-auto md:right-lg md:w-96"
		style:--toast-lift="min(var(--sheet-height), 100dvh - 9rem)"
	>
		{#each toasts as toast (toast.id)}
			<div
				class="pointer-events-auto flex flex-col overflow-hidden rounded-control bg-ink font-interface text-oak shadow-toast-lift
					{toast.exiting ? 'toast-exit' : 'toast-enter'}"
				style="view-transition-name: toast-{toast.id};"
				role="alert"
			>
				<div class="flex items-center gap-[10px] py-xs pl-gutter pr-xs">
					{#if toast.type === 'info'}
						<Info class="shrink-0" size={18} />
					{:else if toast.type === 'success'}
						<CheckCircle class="shrink-0" size={18} />
					{:else if toast.type === 'warning'}
						<TriangleAlert class="shrink-0" size={18} />
					{:else if toast.type === 'error'}
						<XCircle class="shrink-0" size={18} />
					{:else if toast.type === 'update'}
						<Download class="shrink-0" size={18} />
					{/if}
					<div class="flex flex-1 items-center gap-sm">
						<p class="text-label font-semibold"><TagNumberText text={toast.message} /></p>
						{#if toast.action && 'run' in toast.action}
							{@const run = toast.action.run}
							<button
								type="button"
								onclick={() => {
									dismissToast(toast.id);
									run();
								}}
								class="min-h-touch min-w-touch shrink-0 rounded-tag text-label font-extrabold underline underline-offset-[3px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oak"
							>
								{toast.action.label}
							</button>
						{:else if toast.action}
							<!-- eslint-disable svelte/no-navigation-without-resolve -->
							<a
								href={toast.action.href}
								target="_blank"
								rel="noopener noreferrer"
								class="shrink-0 rounded-tag text-label font-extrabold underline underline-offset-[3px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oak"
							>
								{toast.action.label}
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
					</div>
					<button
						type="button"
						class="flex min-h-touch min-w-touch items-center justify-center rounded-control transition-colors hover:bg-oak/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-oak"
						aria-label="Dismiss notification"
						onclick={() => dismissToast(toast.id)}
					>
						<X size={16} />
					</button>
				</div>

				<!-- Auto-dismiss progress bar (only for non-persistent toasts) -->
				{#if !toast.exiting && !toast.persistent}
					<div class="h-0.5 w-full bg-oak/15">
						<div
							class="toast-progress h-full bg-oak/50"
							style="--duration: {TOAST_DURATION_MS}ms;"
						></div>
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	/* Short ease-out only (DESIGN.md Motion): up into place above the tab bar, fade down out. */
	.toast-enter {
		animation: toast-in 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.toast-exit {
		animation: toast-out 220ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	.toast-progress {
		animation: toast-progress var(--duration, 4000ms) linear forwards;
	}

	@keyframes toast-in {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
	}

	@keyframes toast-out {
		to {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	@keyframes toast-progress {
		from {
			width: 100%;
		}
		to {
			width: 0%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.toast-enter,
		.toast-exit {
			animation: none;
		}
	}
</style>
