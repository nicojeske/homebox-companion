<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Check, Camera, MapPin, Eye } from 'lucide-svelte';
	import { resetLocationState } from '$lib/stores/locations.svelte';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import Button from '$lib/components/Button.svelte';
	import CreatedItemsModal from '$lib/components/CreatedItemsModal.svelte';

	const workflow = scanWorkflow;

	// Get submission result
	const result = $derived(workflow.submissionResult);

	// Modal state
	let showItemsModal = $state(false);

	// Apply route guard: requires authentication only
	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		routeGuards.success();
	});

	function scanMore() {
		// Keep location, start new scan
		workflow.startNew();
		goto(resolve('/capture'));
	}

	function startOver() {
		// Reset everything including location selection UI
		workflow.reset();
		resetLocationState();
		goto(resolve('/location'));
	}

	function handleParentSelected(id: string, name: string) {
		// Set the selected item as parent for next scan
		workflow.setParentItem(id, name);
		// Start new scan with parent set
		workflow.startNew();
		goto(resolve('/capture'));
	}
</script>

<svelte:head>
	<title>Success - Homebox Companion</title>
</svelte:head>

<div
	class="animate-in flex min-h-[60vh] flex-col items-center justify-center px-lg text-center font-interface text-ink"
>
	<!-- Success mark: the check draws itself on a green disc -->
	<div class="relative mb-section h-24 w-24">
		<div class="success-scale absolute inset-0 rounded-round bg-ok-green"></div>
		<div class="success-scale absolute inset-0 flex items-center justify-center delay-150">
			<Check class="checkmark-draw h-12 w-12 text-card-stock" strokeWidth={2.5} />
		</div>
	</div>

	<!-- Heading -->
	<h2 class="mb-sm text-headline font-bold">Success!</h2>

	<!-- Specific feedback with count and location -->
	{#if result}
		<p class="mb-section text-body text-ink-faded">
			{result.itemCount} item{result.itemCount !== 1 ? 's' : ''} added to {result.locationName}
		</p>

		<!-- Statistics card -->
		<div
			class="mb-section w-full max-w-sm rounded-card border border-card-edge bg-card-stock p-lg shadow-card-lift"
		>
			<div class="grid grid-cols-2 gap-lg text-center">
				<div>
					<div class="text-count font-bold tabular-nums">
						{result.itemCount}
					</div>
					<div class="text-label text-ink-faded">
						Item{result.itemCount !== 1 ? 's' : ''}
					</div>
				</div>
				<div>
					<div class="text-count font-bold tabular-nums">
						{result.photoCount}
					</div>
					<div class="text-label text-ink-faded">
						Photo{result.photoCount !== 1 ? 's' : ''}
					</div>
				</div>
			</div>
		</div>
	{:else}
		<p class="mb-section text-body text-ink-faded">Items have been added to your inventory</p>
	{/if}

	<!-- Action buttons -->
	<div class="w-full max-w-sm space-y-md">
		<!-- Scan more (with location context) -->
		<Button variant="primary" full onclick={scanMore}>
			<Camera size={20} />
			<span>
				{#if workflow.state.parentItemName}
					Scan more in {workflow.state.parentItemName}
				{:else if result?.locationName}
					Scan more in {result.locationName}
				{:else}
					Scan more items
				{/if}
			</span>
		</Button>

		<!-- Change location -->
		<Button variant="line" full onclick={startOver}>
			<MapPin size={20} />
			<span>Choose new location</span>
		</Button>

		<!-- See items (view created items with details) -->
		{#if result?.createdItems && result.createdItems.length > 0}
			<Button variant="line" full onclick={() => (showItemsModal = true)}>
				<Eye size={20} />
				<span>See items</span>
			</Button>
		{/if}
	</div>
</div>

{#if showItemsModal && result?.createdItems}
	<CreatedItemsModal
		items={result.createdItems}
		bind:open={showItemsModal}
		onclose={() => (showItemsModal = false)}
		onScanSubItems={handleParentSelected}
	/>
{/if}
