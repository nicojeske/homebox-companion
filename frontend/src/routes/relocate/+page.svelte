<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		Bluetooth,
		BluetoothOff,
		BluetoothConnected,
		Camera,
		ChevronRight,
		MapPin,
		RotateCcw,
		Trash2,
		Package,
	} from 'lucide-svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import QrScanner from '$lib/components/QrScanner.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { relocateWorkflow, type MoveLogEntry } from '$lib/workflows/relocate.svelte';
	import { relocateLocationWorkflow } from '$lib/workflows/relocateLocation.svelte';
	import { locations } from '$lib/api/locations';
	import type { LocationTreeNode } from '$lib/types';
	import { items } from '$lib/api/items';
	import { showToast } from '$lib/stores/ui.svelte';
	import { resolveScannedCode } from '$lib/services/scanResolver';
	import { getConfig } from '$lib/api/settings';
	import { createLogger } from '$lib/utils/logger';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';

	const log = createLogger({ prefix: 'RelocatePage' });

	// ---------------------------------------------------------------------------
	// State
	// ---------------------------------------------------------------------------

	let showQrScanner = $state(false);
	let isProcessingQr = $state(false);
	let homeboxUrl = $state<string>('');

	/** "Move Items" vs "Move Locations". Always opens in Items mode. */
	let mode = $state<'items' | 'locations'>('items');

	/** The workflow driving the current mode's destination panel. */
	const activeWorkflow = $derived(mode === 'items' ? relocateWorkflow : relocateLocationWorkflow);

	/** Blob URL cache: itemId → object URL string (for thumbnails) */
	let thumbnailUrls = $state<Record<string, string>>({});
	/** Track revoke functions to avoid memory leaks */
	let thumbnailRevokes: Record<string, () => void> = {};
	/** Which thumbnailId is currently loaded per item, so a changed primary photo reloads */
	let loadedThumbnailIds: Record<string, string> = {};

	// ---------------------------------------------------------------------------
	// BLE scanner lifecycle
	// ---------------------------------------------------------------------------

	let unsubscribeScan: (() => void) | null = null;
	let destroyed = false;

	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.relocate()) return;

		// Restore a persisted move log (and destination, if scanned recently) from
		// before a reload. Must happen before any scan handling this page lifetime.
		await relocateWorkflow.restoreSession();
		await relocateLocationWorkflow.restoreSession();

		// The move takes the scans over from the scan router while this page is open (never
		// after it closed: a task left registered would swallow every later scan).
		if (destroyed) return;
		unsubscribeScan = scanRouter.registerTask({
			label: 'Moving',
			onCode: (_code, raw) => handleScan(raw),
		});
		// Load Homebox URL for opening items
		try {
			const config = await getConfig();
			homeboxUrl = config.homebox_url;
		} catch (err) {
			log.error('Failed to load config:', err);
		}
	});

	onDestroy(() => {
		destroyed = true;
		unsubscribeScan?.();
		// Revoke all cached thumbnail blob URLs
		for (const revoke of Object.values(thumbnailRevokes)) {
			revoke();
		}
	});

	// ---------------------------------------------------------------------------
	// Scan handler (shared between BLE and camera)
	// ---------------------------------------------------------------------------

	function findAncestors(
		nodes: LocationTreeNode[],
		targetId: string,
		ancestors: string[] = []
	): string[] | null {
		for (const node of nodes) {
			if (node.id === targetId) return ancestors;
			const found = findAncestors((node.children ?? []) as LocationTreeNode[], targetId, [
				...ancestors,
				node.name,
			]);
			if (found !== null) return found;
		}
		return null;
	}

	async function handleScan(rawText: string): Promise<void> {
		if (isProcessingQr || relocateWorkflow.processing || relocateLocationWorkflow.processing) {
			return;
		}
		isProcessingQr = true;
		showQrScanner = false;

		try {
			const parsed = await resolveScannedCode(rawText);

			if (mode === 'locations') {
				if (parsed.kind === 'location') {
					const uuid = parsed.locationId;

					if (!relocateLocationWorkflow.targetLocation) {
						const [loc, tree] = await Promise.all([locations.get(uuid), locations.tree()]);
						const ancestors = findAncestors(tree as LocationTreeNode[], uuid) ?? [];
						relocateLocationWorkflow.setTargetLocation(loc.id, loc.name, ancestors);
						showToast(`Destination: ${loc.name}`, 'success');
						return;
					}

					await relocateLocationWorkflow.processLocationScan(uuid);
					return;
				}

				if (parsed.kind === 'asset') {
					showToast('Scan a location, not an item, in Locations mode.', 'warning');
					return;
				}

				showToast('Unrecognised QR code.', 'warning');
				return;
			}

			if (parsed.kind === 'location') {
				const uuid = parsed.locationId;
				const [loc, tree] = await Promise.all([locations.get(uuid), locations.tree()]);
				const ancestors = findAncestors(tree as LocationTreeNode[], uuid) ?? [];
				relocateWorkflow.setTargetLocation(loc.id, loc.name, ancestors);
				showToast(`Destination: ${loc.name}`, 'success');
				return;
			}

			if (parsed.kind === 'asset') {
				await relocateWorkflow.processItemScan(parsed.assetId);
				// Load thumbnail for new log entry if available
				const entry = relocateWorkflow.moveLog[0];
				if (entry?.thumbnailId && loadedThumbnailIds[entry.itemId] !== entry.thumbnailId) {
					loadThumbnail(entry.itemId, entry.thumbnailId);
				}
				return;
			}

			showToast('Unrecognised QR code.', 'warning');
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			showToast(`Scan error: ${msg}`, 'error');
			log.error('Scan handling error:', err);
		} finally {
			isProcessingQr = false;
		}
	}

	// ---------------------------------------------------------------------------
	// Thumbnail loading
	// ---------------------------------------------------------------------------

	function loadThumbnail(itemId: string, thumbnailId: string): void {
		loadedThumbnailIds[itemId] = thumbnailId;
		items
			.getThumbnail(itemId, thumbnailId, { width: 256 })
			.then((result) => {
				// Revoke previous blob URL if any
				thumbnailRevokes[itemId]?.();
				thumbnailUrls = { ...thumbnailUrls, [itemId]: result.url };
				thumbnailRevokes[itemId] = result.revoke;
				log.debug(`Loaded thumbnail for item ${itemId}`);
			})
			.catch((err) => {
				log.warn(`Failed to load thumbnail for item ${itemId} (attachment ${thumbnailId}):`, err);
				// Placeholder will show instead
			});
	}

	// Load thumbnails for entries that don't yet have a URL (e.g. after undo-reload)
	$effect(() => {
		for (const entry of relocateWorkflow.moveLog) {
			if (entry.thumbnailId && loadedThumbnailIds[entry.itemId] !== entry.thumbnailId) {
				log.debug(
					`Loading thumbnail for ${entry.itemName} (${entry.itemId}): ${entry.thumbnailId}`
				);
				loadThumbnail(entry.itemId, entry.thumbnailId);
			} else if (!entry.thumbnailId) {
				log.debug(`Item ${entry.itemName} (${entry.itemId}) has no thumbnailId`);
			}
		}
	});

	// ---------------------------------------------------------------------------
	// Actions
	// ---------------------------------------------------------------------------

	async function connectScanner(): Promise<void> {
		await bleScanner.connect();
	}

	async function disconnectScanner(): Promise<void> {
		await bleScanner.disconnect();
	}

	function openCamera(): void {
		showQrScanner = true;
	}

	async function handleUndo(index: number): Promise<void> {
		if (mode === 'locations') {
			await relocateLocationWorkflow.undoMove(index);
			return;
		}
		await relocateWorkflow.undoMove(index);
	}

	function clearLog(): void {
		if (mode === 'locations') {
			relocateLocationWorkflow.clearLog();
			return;
		}
		// Revoke all blob URLs before clearing
		for (const [itemId, revoke] of Object.entries(thumbnailRevokes)) {
			revoke();
			delete thumbnailRevokes[itemId];
		}
		thumbnailUrls = {};
		loadedThumbnailIds = {};
		relocateWorkflow.clearLog();
	}

	function openItemInHomebox(entry: MoveLogEntry): void {
		if (!homeboxUrl) {
			showToast('Homebox URL not available', 'warning');
			return;
		}
		const itemUrl = `${homeboxUrl}/a/${encodeURIComponent(entry.assetId)}`;
		window.open(itemUrl, '_blank');
	}

	function formatTime(date: Date): string {
		return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	}
</script>

<AppContainer>
	<div class="flex min-h-screen flex-col gap-lg pb-section pt-sm">
		<!-- Header -->
		<div class="flex items-center justify-between gap-md">
			<h1 class="font-interface text-headline text-ink {device.isWide ? '' : 'sr-only'}">
				{mode === 'items' ? 'Move Items' : 'Move Locations'}
			</h1>
			{#if activeWorkflow.moveLog.length > 0}
				<Button variant="text" onclick={clearLog}>
					<Trash2 size={14} />
					Clear log
				</Button>
			{/if}
		</div>

		<!-- Mode toggle -->
		<div class="grid grid-cols-2 gap-sm">
			<Chip selected={mode === 'items'} onclick={() => (mode = 'items')}>Items</Chip>
			<Chip selected={mode === 'locations'} onclick={() => (mode = 'locations')}>Locations</Chip>
		</div>

		<!-- BLE Scanner status -->
		<div>
			<SectionTab label="Scanner" flush />
			<Card>
				{#if !bleScanner.isSupported}
					<div class="flex items-center gap-md text-ink-faded">
						<BluetoothOff size={20} class="shrink-0" />
						<p class="font-interface text-body">
							Web Bluetooth not supported in this browser. Use the camera below.
						</p>
					</div>
				{:else if bleScanner.connected}
					<div class="flex items-center justify-between gap-md">
						<div class="flex items-center gap-md">
							<BluetoothConnected size={20} class="shrink-0 text-ink" />
							<p class="font-interface text-body text-ink">Scanner connected</p>
						</div>
						<Button variant="text" onclick={disconnectScanner}>Disconnect</Button>
					</div>
				{:else}
					<div class="flex items-center justify-between gap-md">
						<div class="flex items-center gap-md">
							<Bluetooth size={20} class="shrink-0 text-ink-faded" />
							<p class="font-interface text-body text-ink-faded">
								{bleScanner.connecting ? 'Connecting…' : 'No scanner connected'}
							</p>
						</div>
						<Button variant="line" onclick={connectScanner} disabled={bleScanner.connecting}>
							{bleScanner.connecting ? 'Connecting…' : 'Connect Scanner'}
						</Button>
					</div>
					{#if bleScanner.error}
						<p class="mt-sm font-interface text-label text-late-red">{bleScanner.error}</p>
					{/if}
				{/if}

				<!-- Camera fallback -->
				<div class="mt-md border-t border-ruled-line pt-md">
					<Button
						variant="line"
						full
						onclick={openCamera}
						disabled={isProcessingQr || activeWorkflow.processing}
					>
						<Camera size={16} />
						Scan with camera
					</Button>
				</div>
			</Card>
		</div>

		<!-- Target location -->
		<div>
			<SectionTab label="Destination Location" flush />
			<Card variant={activeWorkflow.targetLocation ? 'selected' : 'default'}>
				{#if activeWorkflow.targetLocation}
					<div class="flex items-center justify-between gap-md">
						<div class="flex min-w-0 items-center gap-md">
							<MapPin size={20} class="shrink-0 text-ink" />
							<div class="min-w-0">
								{#if activeWorkflow.targetLocationPath.length > 0}
									<p
										class="mb-hairline flex flex-wrap items-center gap-x-xs font-interface text-label text-ink-faded"
									>
										{#each activeWorkflow.targetLocationPath as ancestor, i (i)}
											{#if i > 0}
												<ChevronRight size={12} class="shrink-0" />
											{/if}
											<span>{ancestor}</span>
										{/each}
									</p>
								{/if}
								<span class="font-record text-card-name text-ink">
									{activeWorkflow.targetLocation.name}
								</span>
							</div>
						</div>
						<Button variant="text" onclick={() => activeWorkflow.clearTargetLocation()}
							>Clear</Button
						>
					</div>
				{:else}
					<div class="flex items-center gap-md text-ink-faded">
						<MapPin size={20} class="shrink-0" />
						<p class="font-interface text-body">
							{mode === 'items'
								? 'Scan a location QR code to set the destination.'
								: 'Scan a location QR code to set the destination, then scan another location to move it here.'}
						</p>
					</div>
				{/if}
			</Card>
		</div>

		{#if mode === 'items'}
			<!-- Item move log -->
			{#if relocateWorkflow.moveLog.length > 0}
				<div>
					<SectionTab
						label="{relocateWorkflow.moveLog.length} {relocateWorkflow.moveLog.length === 1
							? 'item'
							: 'items'} moved this session"
						flush
					/>

					<ul
						class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline font-interface text-ink"
					>
						{#each relocateWorkflow.moveLog as entry, index (entry.itemId + entry.movedAt.toISOString())}
							<li
								class="flex items-center gap-md py-[10px] transition-opacity {entry.undone
									? 'opacity-60'
									: ''}"
							>
								<ItemPhoto src={thumbnailUrls[entry.itemId]} alt={entry.itemName} size="entry" />

								<!-- Item info (clickable) -->
								<button
									type="button"
									onclick={() => openItemInHomebox(entry)}
									disabled={entry.undone}
									class="min-w-0 flex-1 rounded-tag text-left disabled:cursor-default {FOCUS_RING}"
									title={entry.undone ? 'Item was undone' : 'Click to open in Homebox'}
								>
									<p
										class="truncate font-record text-typed-entry {entry.undone
											? 'text-ink-faded line-through'
											: 'text-ink'}"
									>
										{entry.itemName}
									</p>
									<p class="truncate text-label text-ink-faded">
										{entry.previousLocationName ?? '—'}
										→
										{entry.targetLocationName}
									</p>
									<p class="text-caption text-ink-pencil">{formatTime(entry.movedAt)}</p>
								</button>

								<!-- Undo button -->
								<button
									type="button"
									onclick={() => handleUndo(index)}
									disabled={entry.undone || relocateWorkflow.processing}
									class="relative flex min-h-9 shrink-0 items-center gap-xs rounded-control px-md font-interface text-label font-bold transition-colors disabled:opacity-50 {FOCUS_RING} {TOUCH_HIT_AREA} {entry.undone
										? 'cursor-default text-ink-pencil'
										: 'text-ink-faded hover:bg-oak-raised hover:text-ink'}"
									title={entry.undone ? 'Already undone' : 'Undo this move'}
								>
									<RotateCcw size={12} />
									{entry.undone ? 'Undone' : 'Undo'}
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<!-- Empty state -->
				<div
					class="flex flex-col items-center justify-center gap-md rounded-card border border-dashed border-card-edge py-isolate text-ink-faded"
				>
					<Package size={32} />
					<p class="font-interface text-body">No items moved yet.</p>
					<p class="font-interface text-label text-ink-pencil">
						{#if relocateWorkflow.targetLocation}
							Scan an item QR code to move it.
						{:else}
							Scan a location QR code first.
						{/if}
					</p>
				</div>
			{/if}
		{:else}
			<!-- Location move log -->
			{#if relocateLocationWorkflow.moveLog.length > 0}
				<div>
					<SectionTab
						label="{relocateLocationWorkflow.moveLog.length} {relocateLocationWorkflow.moveLog
							.length === 1
							? 'location'
							: 'locations'} moved this session"
						flush
					/>

					<ul
						class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline font-interface text-ink"
					>
						{#each relocateLocationWorkflow.moveLog as entry, index (entry.locationId + entry.movedAt.toISOString())}
							<li
								class="flex items-center gap-md py-[10px] transition-opacity {entry.undone
									? 'opacity-60'
									: ''}"
							>
								<ItemPhoto icon={MapPin} size="entry" />

								<!-- Location info -->
								<div class="min-w-0 flex-1">
									<p
										class="truncate font-record text-typed-entry {entry.undone
											? 'text-ink-faded line-through'
											: 'text-ink'}"
									>
										{entry.locationName}
									</p>
									<p class="truncate text-label text-ink-faded">
										{entry.previousParentName ?? 'Top level'}
										→
										{entry.targetLocationName}
									</p>
									<p class="text-caption text-ink-pencil">{formatTime(entry.movedAt)}</p>
								</div>

								<!-- Undo button -->
								<button
									type="button"
									onclick={() => handleUndo(index)}
									disabled={entry.undone || relocateLocationWorkflow.processing}
									class="relative flex min-h-9 shrink-0 items-center gap-xs rounded-control px-md font-interface text-label font-bold transition-colors disabled:opacity-50 {FOCUS_RING} {TOUCH_HIT_AREA} {entry.undone
										? 'cursor-default text-ink-pencil'
										: 'text-ink-faded hover:bg-oak-raised hover:text-ink'}"
									title={entry.undone ? 'Already undone' : 'Undo this move'}
								>
									<RotateCcw size={12} />
									{entry.undone ? 'Undone' : 'Undo'}
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<!-- Empty state -->
				<div
					class="flex flex-col items-center justify-center gap-md rounded-card border border-dashed border-card-edge py-isolate text-ink-faded"
				>
					<MapPin size={32} />
					<p class="font-interface text-body">No locations moved yet.</p>
					<p class="font-interface text-label text-ink-pencil">
						{#if relocateLocationWorkflow.targetLocation}
							Scan a location QR code to move it here.
						{:else}
							Scan a location QR code first.
						{/if}
					</p>
				</div>
			{/if}
		{/if}

		<!-- Processing indicator -->
		{#if activeWorkflow.processing}
			<div class="bottom-nav-offset fixed left-1/2 -translate-x-1/2">
				<div
					class="rounded-card border border-card-edge bg-ink px-lg py-sm font-interface text-body text-oak shadow-toast-lift"
				>
					Processing…
				</div>
			</div>
		{/if}
	</div>
</AppContainer>

<!-- QR Scanner Modal -->
{#if showQrScanner}
	<QrScanner
		onScan={handleScan}
		onClose={() => (showQrScanner = false)}
		onError={(err) => {
			showToast(`Camera error: ${err}`, 'error');
			showQrScanner = false;
		}}
	/>
{/if}
