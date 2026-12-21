<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, onDestroy } from 'svelte';
	import { locations as locationsApi } from '$lib/api';
	import { ApiError } from '$lib/api/client';
	import { authStore } from '$lib/stores/auth.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { fetchTags } from '$lib/stores/tags.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';
	import { resolveScannedCode } from '$lib/services/scanResolver';
	import type { Location } from '$lib/types';
	import Button from '$lib/components/Button.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import StepIndicator from '$lib/components/StepIndicator.svelte';
	import LocationModal from '$lib/components/LocationModal.svelte';
	import ItemPickerModal from '$lib/components/ItemPickerModal.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import QrScanner from '$lib/components/QrScanner.svelte';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import RecoveryBanner from '$lib/components/RecoveryBanner.svelte';
	import type { SessionSummary } from '$lib/services/sessionPersistence';
	import {
		MapPin,
		SquarePen,
		ArrowRight,
		Package,
		Search,
		X,
		Home,
		ChevronRight,
		FolderOpen,
		Plus,
		Bluetooth,
		BluetoothOff,
		BluetoothConnected,
		Camera,
	} from 'lucide-svelte';

	const log = createLogger({ prefix: 'LocationPage' });

	// Local UI state
	let searchQuery = $state('');

	// Modal state
	let showLocationModal = $state(false);
	let locationModalMode = $state<'create' | 'edit'>('create');
	let createParentLocation = $state<{ id: string; name: string } | null>(null);

	// Item picker modal state
	let showItemPicker = $state(false);

	// QR Scanner state
	let showQrScanner = $state(false);

	// BLE Scanner
	let unsubscribeScan: (() => void) | null = null;
	let destroyed = false;

	// Session recovery state
	let hasRecovery = $state(false);
	let recoverySummary = $state<SessionSummary | null>(null);
	let isRecovering = $state(false);
	let isProcessingQr = $state(false);

	// Derived: filtered locations based on search (uses store's flatList)
	let filteredLocations = $derived(
		searchQuery.trim() === ''
			? []
			: locationStore.flatList.filter(
					(item) =>
						item.location.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
						item.path.toLowerCase().includes(searchQuery.toLowerCase())
				)
	);

	let isSearching = $derived(searchQuery.trim().length > 0);

	// Reload locations when session is restored after expiry
	// Use a simple variable to track previous state (not reactive, just storage)
	let prevSessionExpired = false;

	$effect(() => {
		const currentExpired = authStore.sessionExpired;
		// Detect transition from expired -> restored
		if (prevSessionExpired && !currentExpired) {
			locationNavigator.loadTree();
			fetchTags();
		}
		// Update previous state (plain variable, not tracked by Svelte)
		prevSessionExpired = currentExpired;
	});

	// Apply route guard: requires auth, redirects to capture if already in workflow
	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.location()) return;

		// Check for recoverable session
		try {
			hasRecovery = await scanWorkflow.hasRecoverableSession();
			if (hasRecovery) {
				recoverySummary = await scanWorkflow.getRecoverySummary();
			}
		} catch (err) {
			log.warn('Failed to check for recoverable session:', err);
		}

		await locationNavigator.loadTree();
		await fetchTags();

		// Picking a location takes the scans over from the scan router while this page is open (never
		// after it closed: a task left registered would swallow every later scan).
		if (destroyed) return;
		unsubscribeScan = scanRouter.registerTask({
			label: 'Adding',
			onCode: (_code, raw) => handleScan(raw),
		});
	});

	onDestroy(() => {
		destroyed = true;
		unsubscribeScan?.();
	});

	// Handler for pull-to-refresh: refreshes current view without resetting navigation
	async function handlePullRefresh() {
		const path = locationStore.path;

		if (locationStore.selected) {
			// Refresh selected location's details
			await locationNavigator.refreshSelected();
		} else if (path.length > 0) {
			// Drilled into a location - refresh current level
			const parentId = path[path.length - 1].id;
			await locationNavigator.refreshCurrentLevel(parentId);
			await locationNavigator.updateBreadcrumbNames();
		} else {
			// At root level - refresh everything
			await locationNavigator.loadTree();
		}

		// Always refresh tags to pick up new tags created by other users
		try {
			await fetchTags(true); // force refresh
		} catch (error) {
			log.warn('Failed to refresh tags during pull-to-refresh', error);
		}
	}

	function selectFromSearch(item: { location: Location; path: string }) {
		locationNavigator.selectLocation(item.location, item.path);
		searchQuery = '';
	}

	function selectCurrentLocation() {
		// Use the stored current location from navigateInto instead of traversing stale tree
		if (locationNavigator.currentLocation) {
			const pathStr = locationStore.path.map((p) => p.name).join(' / ');
			locationNavigator.selectLocation(locationNavigator.currentLocation, pathStr);
		}
	}

	async function changeSelection() {
		await locationNavigator.clearSelection();
	}

	function continueToCapture() {
		if (!locationStore.selected) {
			showToast('Please select a location', 'warning');
			return;
		}
		goto(resolve('/capture'));
	}

	function openCreateModal(parent: { id: string; name: string } | null = null) {
		locationModalMode = 'create';
		createParentLocation = parent;
		showLocationModal = true;
	}

	function openEditModal() {
		locationModalMode = 'edit';
		showLocationModal = true;
	}

	async function handleSaveLocation(data: {
		name: string;
		description: string;
		parentId: string | null;
	}) {
		try {
			if (locationModalMode === 'create') {
				const newLocation = await locationsApi.create({
					name: data.name,
					description: data.description,
					parent_id: data.parentId,
				});

				log.debug('Created location:', newLocation.name, 'under parent:', data.parentId);

				// Refresh current level by fetching parent's children directly
				// This avoids tree traversal and works at any depth
				await locationNavigator.refreshCurrentLevel(data.parentId);

				showToast(`Location "${newLocation.name}" created`, 'success');
			} else if (locationModalMode === 'edit' && locationStore.selected) {
				const updatedLocation = await locationsApi.update(locationStore.selected.id, {
					name: data.name,
					description: data.description,
				});

				log.debug('Updated location:', updatedLocation.name);

				// Update selected location with new data
				const locationData: Location = {
					id: updatedLocation.id,
					name: updatedLocation.name,
					description: updatedLocation.description,
					children: locationStore.selected.children || [],
				};
				locationStore.setSelected(locationData);

				// Update workflow with new name
				scanWorkflow.setLocation(locationData.id, locationData.name, locationStore.selectedPath);

				// Refresh flat list for search - fetch tree to preserve hierarchy for disambiguation
				try {
					const tree = await locationsApi.tree();
					locationStore.setTree(tree);
					locationStore.setFlatList(tree);
				} catch (error) {
					log.warn('Failed to refresh search list after edit', error);
				}

				showToast(`Location "${updatedLocation.name}" updated`, 'success');
			}
		} catch (error) {
			log.error('Failed to save location', error);
			// Re-throw to let LocationModal handle the error display
			throw error;
		}
	}

	// Scanner handlers (BLE + camera QR)
	function openQrScanner() {
		showQrScanner = true;
	}

	function closeQrScanner() {
		showQrScanner = false;
	}

	async function connectScanner() {
		await bleScanner.connect();
	}

	async function disconnectScanner() {
		await bleScanner.disconnect();
	}

	async function handleScan(decodedText: string) {
		if (isProcessingQr) return;
		showQrScanner = false;
		isProcessingQr = true;

		try {
			// Resolve shortened URLs (bit.ly, etc.) and parse into a structured code.
			// Supports both the legacy URL tag (https://homebox.example.com/location/{uuid})
			// and the compact tag format (l{uuid}).
			const parsed = await resolveScannedCode(decodedText);

			if (parsed.kind !== 'location') {
				showToast('Invalid QR code. Not a Homebox location.', 'error');
				return;
			}

			const locationId = parsed.locationId;

			// Fetch location details from API
			const location = await locationsApi.get(locationId);

			if (!location) {
				showToast('Location not found in your Homebox.', 'error');
				return;
			}

			// Build location path - for QR scans, we just use the location name
			// since we don't have the parent hierarchy from a single API call
			const locationPath = location.name;

			// Set the location
			const locationData: Location = {
				id: location.id,
				name: location.name,
				description: location.description || '',
				itemCount: location.itemCount ?? 0,
				children: location.children || [],
			};

			locationNavigator.selectLocation(locationData, locationPath);
		} catch (error) {
			log.error('QR scan error', error);
			if (error instanceof ApiError) {
				if (error.status === 401) {
					showToast('Session expired. Please log in again.', 'error');
				} else if (error.status === 404) {
					showToast('Location not found in your Homebox.', 'error');
				} else {
					showToast('Failed to load location. Please try again.', 'error');
				}
			} else {
				showToast('Failed to load location. Please try again.', 'error');
			}
		} finally {
			isProcessingQr = false;
		}
	}

	function handleScanError(error: string) {
		log.warn('QR Scanner error:', error);
	}

	// Item picker handlers
	function openItemPicker() {
		showItemPicker = true;
	}

	function handleParentItemSelect(id: string, name: string) {
		if (id && name) {
			scanWorkflow.setParentItem(id, name);
		} else {
			scanWorkflow.clearParentItem();
		}
	}

	// Session recovery handlers
	async function handleResumeSession() {
		isRecovering = true;
		try {
			const success = await scanWorkflow.recover();
			if (success) {
				hasRecovery = false;
				recoverySummary = null;
				showToast('Session recovered!', 'success');
				// Navigate based on recovered status
				const status = scanWorkflow.state.status;
				if (status === 'reviewing' || status === 'confirming') {
					goto(resolve('/review'));
				} else if (status === 'capturing' || status === 'partial_analysis') {
					goto(resolve('/capture'));
				}
			} else {
				showToast('Failed to recover session', 'error');
				hasRecovery = false;
			}
		} catch (err) {
			log.error('Recovery failed:', err);
			showToast('Failed to recover session', 'error');
			hasRecovery = false;
		} finally {
			isRecovering = false;
		}
	}

	async function handleDismissRecovery() {
		await scanWorkflow.clearPersistedSession();
		hasRecovery = false;
		recoverySummary = null;
		showToast('Previous session cleared', 'info');
	}
</script>

<svelte:head>
	<title>Select Location - Homebox Companion</title>
</svelte:head>

<PullToRefresh
	onRefresh={handlePullRefresh}
	enabled={!locationNavigator.isLoading && !showLocationModal && !showItemPicker && !showQrScanner}
>
	<div class="animate-in font-interface text-ink">
		<StepIndicator currentStep={1} />

		<h2 class="mb-xs text-headline font-bold">Select location</h2>
		<p class="mb-section text-body text-ink-faded">Choose where your items will be stored</p>

		{#if hasRecovery && recoverySummary && !locationStore.selected}
			<RecoveryBanner
				summary={recoverySummary}
				onResume={handleResumeSession}
				onDismiss={handleDismissRecovery}
				loading={isRecovering}
			/>
		{/if}

		{#if locationStore.selected}
			<BackLink href="/location" label="Choose a different location" onclick={changeSelection} />
		{/if}

		{#if locationNavigator.isLoading}
			<!-- Skeleton loading state -->
			<div class="space-y-md">
				<!-- Search skeleton -->
				<div class="mb-lg flex gap-sm">
					<Skeleton width="100%" height="48px" rounded="xl" />
					<Skeleton width="48px" height="48px" rounded="xl" />
				</div>

				<!-- Location row skeletons -->
				{#each Array(6) as _, i (i)}
					<div
						class="flex items-center gap-md rounded-card border border-card-edge bg-card-stock p-md"
						style="animation-delay: {i * 50}ms;"
					>
						<Skeleton width="42px" height="42px" rounded="sm" />
						<div class="flex-1 space-y-sm">
							<Skeleton width="60%" height="16px" rounded="md" />
							<Skeleton width="40%" height="12px" rounded="md" />
						</div>
						<Skeleton width="20px" height="20px" rounded="full" />
					</div>
				{/each}

				<!-- Create button skeleton -->
				<Skeleton width="100%" height="44px" rounded="xl" class="mt-lg" />
			</div>
		{:else if locationStore.selected}
			<!-- SELECTED STATE -->
			<div class="space-y-lg">
				<!-- Selected location as an index card -->
				<div
					class="rounded-card border border-brass-ink bg-brass-wash p-lg shadow-card-lift"
					aria-label="Selected location"
				>
					<div class="flex items-center gap-md">
						<ItemPhoto size="entry" icon={MapPin} />
						<div class="min-w-0 flex-1">
							<p class="text-label text-ink-faded">Selected location</p>
							<p class="font-record text-typed-entry text-ink">
								{locationStore.selected.name}
							</p>
							{#if locationStore.selectedPath !== locationStore.selected.name}
								<p class="text-label text-ink-faded">
									{locationStore.selectedPath}
								</p>
							{/if}
							{#if locationStore.selected.description}
								<p class="mt-xs text-body text-ink-faded">
									{locationStore.selected.description}
								</p>
							{/if}
						</div>
						<button
							type="button"
							class="flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-brass-ink {FOCUS_RING}"
							onclick={openEditModal}
							title="Edit location"
							aria-label="Edit location"
						>
							<SquarePen size={20} />
						</button>
					</div>
				</div>

				<!-- Continue to Capture -->
				<Button variant="primary" full onclick={continueToCapture}>
					<span>Continue to capture</span>
					<ArrowRight size={20} />
				</Button>

				<!-- Assign to Container Item -->
				<Button
					variant="line"
					full
					onclick={openItemPicker}
					disabled={(locationStore.selected?.itemCount ?? 0) === 0}
				>
					<Package size={20} />
					<span>
						{#if scanWorkflow.state.parentItemName}
							Inside: {scanWorkflow.state.parentItemName}
						{:else}
							Place inside an item ({locationStore.selected?.itemCount ?? 0})
						{/if}
					</span>
				</Button>
			</div>
		{:else}
			<!-- SELECTION STATE -->

			<!-- BLE Scanner -->
			<div class="mb-lg rounded-card border border-card-edge bg-card-stock p-lg">
				<p class="mb-md text-stamp font-bold uppercase text-ink-faded">Scanner</p>

				{#if !bleScanner.isSupported}
					<div class="flex items-center gap-md text-ink-faded">
						<BluetoothOff size={20} class="shrink-0" />
						<p class="text-body">Web Bluetooth not supported. Use the camera below.</p>
					</div>
				{:else if bleScanner.connected}
					<div class="flex items-center justify-between">
						<div class="flex items-center gap-md">
							<BluetoothConnected size={20} class="shrink-0 text-ink" />
							<p class="text-body text-ink">Scanner connected</p>
						</div>
						<Button variant="text" onclick={disconnectScanner}>Disconnect</Button>
					</div>
				{:else}
					<div class="flex items-center justify-between gap-md">
						<div class="flex items-center gap-md">
							<Bluetooth size={20} class="shrink-0 text-ink-faded" />
							<p class="text-body text-ink-faded">
								{bleScanner.connecting ? 'Connecting…' : 'No scanner connected'}
							</p>
						</div>
						<Button variant="line" onclick={connectScanner} disabled={bleScanner.connecting}>
							{bleScanner.connecting ? 'Connecting…' : 'Connect scanner'}
						</Button>
					</div>
					{#if bleScanner.error}
						<p class="mt-sm text-label text-late-red">{bleScanner.error}</p>
					{/if}
				{/if}

				<!-- Camera fallback -->
				<div class="mt-md border-t border-ruled-line pt-md">
					<Button variant="text" onclick={openQrScanner} disabled={isProcessingQr}>
						<Camera size={16} />
						Scan with camera
					</Button>
				</div>
			</div>

			<!-- Search box -->
			<div class="mb-lg">
				<div class="relative flex-1">
					<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-lg">
						<Search class="text-ink-faded" size={20} />
					</div>
					<input
						type="text"
						placeholder="Search all locations..."
						aria-label="Search all locations"
						bind:value={searchQuery}
						class="input pl-11 pr-11"
					/>
					{#if searchQuery}
						<button
							type="button"
							class="absolute inset-y-0 right-0 flex min-w-touch items-center justify-center text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
							aria-label="Clear search"
							onclick={() => (searchQuery = '')}
						>
							<X size={16} />
						</button>
					{/if}
				</div>
			</div>

			{#if isSearching}
				<!-- SEARCH RESULTS -->
				<div>
					{#if filteredLocations.length === 0}
						<div class="py-section text-center text-ink-faded">
							<Search class="mx-auto mb-sm" size={40} />
							<p class="text-body">No locations found for "{searchQuery}"</p>
						</div>
					{:else}
						<p class="mb-sm text-label text-ink-faded">
							{filteredLocations.length} location{filteredLocations.length !== 1 ? 's' : ''} found
						</p>
						<DrawerList ariaLabel="Search results">
							{#each filteredLocations as item (item.location.id)}
								<li class="-mx-md">
									<button
										type="button"
										class="flex w-full items-center gap-md px-md py-[10px] text-left transition-colors hover:bg-oak-raised/60 {FOCUS_RING}"
										onclick={() => selectFromSearch(item)}
									>
										<ItemPhoto size="entry" icon={MapPin} />
										<div class="min-w-0 flex-1">
											<p class="line-clamp-2 font-record text-typed-entry text-ink">
												{item.displayName}
											</p>
											{#if item.displayName !== item.path}
												<p class="truncate text-label text-ink-faded">
													{item.path}
												</p>
											{/if}
										</div>
										{#if item.location.itemCount !== undefined}
											<span class="shrink-0 text-label text-ink-faded"
												>{item.location.itemCount} items</span
											>
										{/if}
									</button>
								</li>
							{/each}
						</DrawerList>
					{/if}
				</div>
			{:else}
				<!-- BROWSE MODE -->

				{#if locationStore.path.length > 0}
					<div class="mb-lg flex items-center gap-xs overflow-x-auto pb-sm text-body">
						<button
							type="button"
							class="relative flex items-center gap-xs whitespace-nowrap rounded-control px-sm py-xs text-ink-faded transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
							onclick={() => locationNavigator.navigateToPath(-1)}
						>
							<Home size={16} />
							<span>All</span>
						</button>

						{#each locationStore.path as pathItem (pathItem.id)}
							{@const index = locationStore.path.indexOf(pathItem)}
							<ChevronRight class="shrink-0 text-ink-pencil" size={16} />
							<button
								type="button"
								class="relative whitespace-nowrap rounded-control px-sm py-xs text-ink-faded transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
								onclick={() => locationNavigator.navigateToPath(index)}
							>
								{pathItem.name}
							</button>
						{/each}
					</div>

					<!-- Select current folder button -->
					<button
						type="button"
						class="group mb-lg flex w-full items-center gap-md rounded-card border border-card-edge bg-card-stock p-md text-left shadow-card-lift transition-colors hover:border-brass-ink {FOCUS_RING}"
						aria-label="Select current location"
						onclick={selectCurrentLocation}
					>
						<ItemPhoto size="entry" icon={MapPin} />
						<div class="min-w-0 flex-1">
							<p class="font-record text-typed-entry text-ink">
								Use "{locationStore.path[locationStore.path.length - 1].name}"
							</p>
							<p class="text-label text-ink-faded">Select as item location</p>
						</div>
						<div class="flex items-center gap-xs text-brass-ink">
							<span class="text-section-tab font-bold">Select</span>
							<ArrowRight size={16} />
						</div>
					</button>
				{/if}

				<!-- Sublocations section -->
				{#if locationStore.currentLevel.length > 0 && locationStore.path.length > 0}
					<SectionTab
						label="Inside {locationStore.path[locationStore.path.length - 1].name}"
						level={3}
					/>
				{/if}

				<!-- Location list -->
				<div class="space-y-md">
					<DrawerList ariaLabel="Locations">
						{#each locationStore.currentLevel as location (location.id)}
							<li class="-mx-md">
								<button
									type="button"
									class="flex w-full items-center gap-md px-md py-[10px] text-left transition-colors hover:bg-oak-raised/60 {FOCUS_RING}"
									onclick={() => locationNavigator.navigateInto(location)}
								>
									<ItemPhoto size="entry" icon={FolderOpen} />
									<div class="min-w-0 flex-1">
										<p class="truncate font-record text-typed-entry text-ink">
											{location.name}
										</p>
										{#if location.description}
											<p class="truncate text-label text-ink-faded">
												{location.description}
											</p>
										{/if}
									</div>
									{#if location.children && location.children.length > 0}
										<div class="flex items-center gap-xs text-label text-ink-faded">
											<span>{location.children.length}</span>
											<ChevronRight size={16} />
										</div>
									{:else if location.itemCount !== undefined}
										<span class="text-label text-ink-faded">{location.itemCount} items</span>
									{/if}
								</button>
							</li>
						{/each}
					</DrawerList>

					<!-- Create new location button -->
					<Button
						variant="line"
						full
						onclick={() => openCreateModal(locationNavigator.getCurrentParent())}
					>
						<Plus size={20} />
						<span>
							{#if locationStore.path.length > 0}
								Create location in {locationStore.path[locationStore.path.length - 1].name}
							{:else}
								Create new location
							{/if}
						</span>
					</Button>
				</div>
			{/if}
		{/if}
	</div>
</PullToRefresh>

<!-- Location Modal -->
<LocationModal
	bind:open={showLocationModal}
	mode={locationModalMode}
	location={locationModalMode === 'edit' ? locationStore.selected : null}
	parentLocation={locationModalMode === 'create' ? createParentLocation : null}
	onsave={handleSaveLocation}
/>

<!-- Item Picker Modal -->
{#if showItemPicker && locationStore.selected}
	<ItemPickerModal
		locationId={locationStore.selected.id}
		currentItemId={scanWorkflow.state.parentItemId}
		onSelect={handleParentItemSelect}
		onClose={() => (showItemPicker = false)}
	/>
{/if}

<!-- QR Scanner Modal -->
{#if showQrScanner}
	<QrScanner onScan={handleScan} onClose={closeQrScanner} onError={handleScanError} />
{/if}
