<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Bluetooth,
		BluetoothOff,
		BluetoothConnected,
		Camera,
		ScanLine,
		MapPin,
		Package,
	} from 'lucide-svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import QrScanner from '$lib/components/QrScanner.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { scanToOpen } from '$lib/services/scanToOpen.svelte';
	import { createLogger } from '$lib/utils/logger';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';

	const log = createLogger({ prefix: 'ScanPage' });

	// ---------------------------------------------------------------------------
	// State
	// ---------------------------------------------------------------------------

	let showQrScanner = $state(false);

	// ---------------------------------------------------------------------------
	// BLE scanner lifecycle - only listens while this page is mounted
	// ---------------------------------------------------------------------------

	let unsubscribeScan: (() => void) | null = null;
	let destroyed = false;

	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.scan()) return;
		if (destroyed) return;

		unsubscribeScan = bleScanner.onScan(handleScan);

		// Deep link support: /scan?code=<raw scanned text>, for external scanners
		// or a phone shortcut. Read once here (not reactively - re-navigating back
		// to /scan with the same URL shouldn't re-fire), then strip the param so a
		// refresh or back-navigation doesn't replay it.
		const code = page.url.searchParams.get('code');
		if (code) {
			replaceState(resolve('/scan'), {});
			await handleScan(code);
		}
	});

	onDestroy(() => {
		destroyed = true;
		unsubscribeScan?.();
	});

	// ---------------------------------------------------------------------------
	// Scan handler (shared between BLE, camera, and the ?code= deep link) -
	// delegates to the shared scanToOpen service so /browse and /items/[id]
	// use exactly the same resolve+navigate logic and re-entrancy guard.
	// ---------------------------------------------------------------------------

	async function handleScan(rawText: string): Promise<void> {
		showQrScanner = false;
		await scanToOpen.handle(rawText);
	}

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

	function closeCamera(): void {
		showQrScanner = false;
	}

	/**
	 * Log and toast only - does NOT close the scanner. `QrScanner` shows its own
	 * file-upload fallback UI for camera errors (e.g. no HTTPS); closing the
	 * scanner here would take that fallback away before the user can use it.
	 */
	function handleScanError(error: string): void {
		log.warn('QR Scanner error:', error);
	}
</script>

<AppContainer>
	<div class="flex min-h-screen flex-col gap-lg pb-section pt-sm">
		<!-- Header -->
		<div>
			<BackLink href="/browse" label="Back to Browse" />
			<h1 class="font-interface text-headline text-ink {device.isWide ? '' : 'sr-only'}">Scan</h1>
			<p class="font-interface text-body text-ink-faded">
				Scan an item's asset tag to open it, or a location tag to browse its contents.
			</p>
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
					<Button variant="line" full onclick={openCamera} disabled={scanToOpen.processing}>
						<Camera size={16} />
						Scan with camera
					</Button>
				</div>
			</Card>
		</div>

		<!-- Hint -->
		<div>
			<SectionTab label="What you can scan" flush />
			<Card>
				<div class="flex flex-col gap-md">
					<div class="flex items-center gap-md">
						<Package size={20} class="shrink-0 text-ink-faded" />
						<p class="font-interface text-body text-ink">
							Item tag &rarr; opens the item's detail page
						</p>
					</div>
					<div class="flex items-center gap-md">
						<MapPin size={20} class="shrink-0 text-ink-faded" />
						<p class="font-interface text-body text-ink">
							Location tag &rarr; opens Browse filtered to it
						</p>
					</div>
					<div class="flex items-center gap-md">
						<ScanLine size={20} class="shrink-0 text-ink-faded" />
						<p class="font-interface text-body text-ink">
							Anything else &rarr; searched as free text in Browse
						</p>
					</div>
				</div>
			</Card>
		</div>

		{#if scanToOpen.processing}
			<p class="font-interface text-label text-ink-faded">Looking that up…</p>
		{/if}
	</div>
</AppContainer>

<!-- QR Scanner Modal -->
{#if showQrScanner}
	<QrScanner onScan={handleScan} onClose={closeCamera} onError={handleScanError} />
{/if}
