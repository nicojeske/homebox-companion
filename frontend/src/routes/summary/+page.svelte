<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, onDestroy } from 'svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { markSessionExpired } from '$lib/stores/auth.svelte';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import { createObjectUrlManager } from '$lib/utils/objectUrl';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import type { ConfirmedItem } from '$lib/types';
	import Button from '$lib/components/Button.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import StepIndicator from '$lib/components/StepIndicator.svelte';
	import StatusIcon from '$lib/components/StatusIcon.svelte';
	import AnalysisProgressBar from '$lib/components/AnalysisProgressBar.svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import DuplicateWarningIcon from '$lib/components/DuplicateWarningIcon.svelte';
	import {
		MapPin,
		ImageIcon,
		Pencil,
		Trash2,
		BarChart3,
		Package,
		AlertCircle,
		Check,
		RefreshCw,
	} from 'lucide-svelte';

	// Get workflow reference
	const workflow = scanWorkflow;

	// Object URL manager for cleanup
	const urlManager = createObjectUrlManager();

	// Derived state from workflow
	const confirmedItems = $derived(workflow.state.confirmedItems);
	const locationPath = $derived(workflow.state.locationPath);
	const parentItemName = $derived(workflow.state.parentItemName);
	const itemStatuses = $derived(workflow.state.itemStatuses);
	const submissionProgress = $derived(workflow.state.submissionProgress);
	const submissionErrors = $derived(workflow.state.submissionErrors);

	// Local UI state
	let isSubmitting = $state(false);

	// Calculate summary statistics
	const totalPhotos = $derived(
		confirmedItems.reduce((count, item) => {
			let photos = 0;
			// Custom thumbnail replaces original, so count as one primary image
			if (item.originalFile || item.customThumbnail) photos++;
			if (item.additionalImages) photos += item.additionalImages.length;
			return count + photos;
		}, 0)
	);

	function getTagName(tagId: string): string {
		const tag = tagStore.tags.find((t) => t.id === tagId);
		return tag?.name ?? tagId;
	}

	// Apply route guard
	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.summary()) return;

		// Show toast if any items have potential duplicates
		const duplicateCount = confirmedItems.filter((item) => item.duplicate_match).length;
		if (duplicateCount > 0) {
			showToast(
				`${duplicateCount} item${duplicateCount > 1 ? 's' : ''} may already exist in your inventory`,
				'warning'
			);
		}
	});

	// Cleanup object URLs on component unmount
	onDestroy(() => urlManager.cleanup());

	function removeItem(index: number) {
		workflow.removeConfirmedItem(index);

		if (confirmedItems.length === 0) {
			goto(resolve('/capture'));
		}
	}

	function editItem(index: number) {
		workflow.editConfirmedItem(index);
		goto(resolve('/review'));
	}

	function getThumbnail(item: ConfirmedItem): string | null {
		if (item.customThumbnail) return item.customThumbnail;
		if (item.originalFile) return urlManager.getUrl(item.originalFile);
		return null;
	}

	// Sync object URLs when items change (cleanup removed files only)
	$effect(() => {
		const currentFiles = confirmedItems
			.map((item) => item.originalFile)
			.filter((f): f is File => f !== undefined);
		urlManager.sync(currentFiles);
	});

	async function submitAll() {
		if (confirmedItems.length === 0) {
			showToast('No items to submit', 'warning');
			return;
		}

		isSubmitting = true;
		// Scroll to top of app
		setTimeout(() => {
			window.scrollTo({ top: 0, behavior: 'smooth' });
		}, 100);
		const result = await workflow.submitAll();
		isSubmitting = false;

		if (result.sessionExpired) {
			// Token missing - trigger re-auth modal
			markSessionExpired();
			return;
		}

		// Show appropriate toast based on results
		if (result.failCount > 0 && result.successCount === 0 && result.partialSuccessCount === 0) {
			showToast('All items failed to create', 'error');
		} else if (result.failCount > 0) {
			showToast(
				`Created ${result.successCount + result.partialSuccessCount} items, ${result.failCount} failed`,
				'warning'
			);
		} else if (result.partialSuccessCount > 0) {
			showToast(
				`${result.partialSuccessCount} item(s) created with missing attachments`,
				'warning'
			);
			goto(resolve('/success'));
		} else if (result.success) {
			goto(resolve('/success'));
		}
	}

	async function retryFailed() {
		if (!workflow.hasFailedItems()) return;

		isSubmitting = true;
		const result = await workflow.retryFailed();
		isSubmitting = false;

		if (result.sessionExpired) {
			// Token missing - trigger re-auth modal
			markSessionExpired();
			return;
		}

		if (result.failCount > 0) {
			showToast(
				`Retried: ${result.successCount + result.partialSuccessCount} succeeded, ${result.failCount} still failing`,
				'warning'
			);
		} else if (result.partialSuccessCount > 0) {
			showToast(
				`Retry complete: ${result.partialSuccessCount} item(s) with missing attachments`,
				'warning'
			);
			goto(resolve('/success'));
		} else if (result.success) {
			goto(resolve('/success'));
		}
	}

	function continueWithSuccessful() {
		// Don't reset here - let success page handle it so location is preserved for "Scan More"
		goto(resolve('/success'));
	}
</script>

<svelte:head>
	<title>Review & Submit - Homebox Companion</title>
</svelte:head>

<div class="animate-in pb-28 font-interface text-ink">
	<StepIndicator currentStep={4} />

	<h2 class="mb-xs text-headline font-bold">Review & submit</h2>
	<p class="mb-section text-body text-ink-faded">Confirm items to add to your inventory</p>

	<!-- Compact location header -->
	{#if locationPath}
		<div class="mb-section flex flex-wrap items-start gap-x-lg gap-y-sm text-body text-ink-faded">
			<!-- Location block -->
			<div class="flex items-center gap-sm">
				<MapPin size={16} />
				<span>Items will be added to:</span>
				<span class="font-bold text-ink">{locationPath}</span>
			</div>

			<!-- Parent item block (if present) -->
			{#if parentItemName}
				<div class="flex items-center gap-sm">
					<span>Inside:</span>
					<span class="font-record font-bold text-ink">{parentItemName}</span>
				</div>
			{/if}
		</div>
	{/if}

	<!-- Submission progress bar -->
	{#if submissionProgress && isSubmitting}
		<div class="mb-lg">
			<AnalysisProgressBar
				current={submissionProgress.current}
				total={submissionProgress.total}
				message={submissionProgress.message || 'Submitting...'}
			/>
		</div>
	{/if}

	<!-- Items list: one index card per item -->
	<div class="mb-section space-y-md">
		{#each confirmedItems as item, index (`${item.name}-${index}`)}
			{@const thumbnail = getThumbnail(item)}
			<div
				class="flex items-start gap-md rounded-card border bg-card-stock p-md shadow-card-lift {item.duplicate_match
					? 'border-brass-ink'
					: 'border-card-edge'}"
			>
				<ItemPhoto src={thumbnail} alt={item.name} size="card" />

				<div class="min-w-0 flex-1">
					<div class="mb-xs flex items-start justify-between gap-sm">
						<div class="flex min-w-0 items-center gap-sm">
							<h3 class="line-clamp-2 font-record text-typed-entry text-ink">
								{item.name}
							</h3>
							{#if item.duplicate_match}
								<DuplicateWarningIcon match={item.duplicate_match} />
							{/if}
						</div>
						<span
							class="shrink-0 rounded-tag bg-ink-faded px-[6px] py-px text-caption font-bold tabular-nums text-oak"
						>
							×{item.quantity}
						</span>
					</div>
					{#if item.description}
						<p class="mb-sm line-clamp-2 text-body text-ink-faded">
							{item.description}
						</p>
					{/if}
					{#if item.tag_ids && item.tag_ids.length > 0}
						<div class="flex flex-wrap gap-xs">
							{#each item.tag_ids.slice(0, 3) as tagId (tagId)}
								<span
									class="rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink-faded"
								>
									{getTagName(tagId)}
								</span>
							{/each}
							{#if item.tag_ids.length > 3}
								<span
									class="rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink-faded"
								>
									+{item.tag_ids.length - 3}
								</span>
							{/if}
						</div>
					{/if}
				</div>

				<!-- Action buttons / status -->
				<div class="flex min-w-11 flex-col items-center justify-start gap-xs">
					{#if itemStatuses[index] && itemStatuses[index] !== 'pending'}
						<!-- Show status icon during/after submission -->
						<StatusIcon status={itemStatuses[index]} />
					{:else}
						<button
							type="button"
							class="flex h-11 w-11 items-center justify-center rounded-control text-ink-faded transition-colors hover:text-brass-ink disabled:opacity-50 {FOCUS_RING}"
							aria-label="Edit item"
							title="Edit item"
							disabled={isSubmitting}
							onclick={() => editItem(index)}
						>
							<Pencil size={20} />
						</button>
						<button
							type="button"
							class="flex h-11 w-11 items-center justify-center rounded-control text-ink-faded transition-colors hover:text-late-red disabled:opacity-50 {FOCUS_RING}"
							aria-label="Remove item"
							title="Remove item"
							disabled={isSubmitting}
							onclick={() => removeItem(index)}
						>
							<Trash2 size={20} />
						</button>
					{/if}
				</div>
			</div>
		{/each}
	</div>

	<!-- Summary statistics card -->
	<div class="mb-section rounded-card border border-card-edge bg-card-stock p-lg">
		<div class="mb-md flex items-center gap-sm">
			<BarChart3 class="text-ink-faded" size={16} />
			<span class="text-section-tab font-bold">Summary</span>
		</div>
		<ul class="space-y-sm text-body text-ink-faded">
			<li class="flex items-center gap-sm">
				<Package size={16} />
				{confirmedItems.length} item{confirmedItems.length !== 1 ? 's' : ''} ready to submit
			</li>
			<li class="flex items-center gap-sm">
				<ImageIcon size={16} />
				{totalPhotos} photo{totalPhotos !== 1 ? 's' : ''} will be uploaded
			</li>
		</ul>
	</div>

	<!-- Error details (shown when there are submission errors) -->
	{#if submissionErrors.length > 0}
		<div class="mb-section rounded-card border border-late-red bg-card-stock p-lg" role="alert">
			<div class="flex items-start gap-md">
				<AlertCircle class="mt-hairline shrink-0 text-late-red" size={20} />
				<div class="min-w-0 flex-1">
					<h4 class="mb-sm text-body font-bold text-late-red">
						{submissionErrors.length === 1 ? 'Error' : `${submissionErrors.length} Errors`} occurred during
						submission
					</h4>
					<ul class="space-y-sm text-body text-ink">
						{#each submissionErrors as error, i (i)}
							<li class="flex items-start gap-sm">
								<span class="shrink-0 text-late-red">•</span>
								<span class="break-words">{error}</span>
							</li>
						{/each}
					</ul>
				</div>
			</div>
		</div>
	{/if}
</div>

<!-- Sticky Submit button at bottom - above navigation bar -->
<div class="bottom-nav-offset fixed left-0 right-0 z-40 border-t border-card-edge bg-oak p-lg">
	<AppContainer class="space-y-md">
		{#if !workflow.hasFailedItems() && !workflow.allItemsSuccessful()}
			<Button variant="primary" full size="lg" loading={isSubmitting} onclick={submitAll}>
				<Check size={20} />
				<span>Submit all items ({confirmedItems.length})</span>
			</Button>
		{:else if workflow.hasFailedItems()}
			<Button variant="primary" full size="lg" loading={isSubmitting} onclick={retryFailed}>
				<RefreshCw size={20} />
				<span>Retry failed items</span>
			</Button>

			<Button variant="line" full disabled={isSubmitting} onclick={continueWithSuccessful}>
				<Check size={20} />
				<span>Continue with successful items</span>
			</Button>
		{/if}
	</AppContainer>
</div>
