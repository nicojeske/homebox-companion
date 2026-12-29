<script lang="ts">
	import { WifiOff, Download, Smartphone, X } from 'lucide-svelte';
	import type { Snippet } from 'svelte';
	import '../app.css';
	import '$lib/theme/fonts.css';
	import Toast from '$lib/components/Toast.svelte';
	import BulkPrintSheet from '$lib/components/selection/BulkPrintSheet.svelte';
	import BulkRunSheets from '$lib/components/selection/BulkRunSheets.svelte';
	import MergeFlowSheet from '$lib/components/cleanup/MergeFlowSheet.svelte';
	import MergeRunSheet from '$lib/components/cleanup/MergeRunSheet.svelte';
	import { locationMergeFlow } from '$lib/workflows/locationMerge.svelte';
	import { tagMergeFlow } from '$lib/workflows/tagMerge.svelte';
	import SessionExpiredModal from '$lib/components/SessionExpiredModal.svelte';
	import PhoneHeader from '$lib/components/shell/PhoneHeader.svelte';
	import PhoneSelectionBar from '$lib/components/selection/PhoneSelectionBar.svelte';
	import { selectionBar } from '$lib/selection/phoneBar.svelte';
	import TabBar from '$lib/components/shell/TabBar.svelte';
	import MoreSheet from '$lib/components/shell/MoreSheet.svelte';
	import Sidebar from '$lib/components/shell/Sidebar.svelte';
	import TopBar from '$lib/components/shell/TopBar.svelte';
	import CollectionSelector from '$lib/components/CollectionSelector.svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import FrameFlash from '$lib/components/shell/FrameFlash.svelte';
	import MoveVisitGuard from '$lib/components/move/MoveVisitGuard.svelte';
	import TaskStrip from '$lib/components/shell/TaskStrip.svelte';
	import ScanCamera from '$lib/components/camera/ScanCamera.svelte';
	import CameraShotReview from '$lib/components/photo-edit/CameraShotReview.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { listenToBleScanner, scanRouter } from '$lib/scan/scanRouter.svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { uiStore, showToast } from '$lib/stores/ui.svelte';
	import { pwaInstallStore } from '$lib/stores/pwaInstall.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { shell } from '$lib/stores/shell.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { getIsDemoModeExplicit } from '$lib/api/settings';
	import { headerTitle, navPath, phoneNav, sidebarNav } from '$lib/navigation/config';
	import { handleShortcutKeydown } from '$lib/navigation/shortcuts';
	import { watchFreshness } from '$lib/search/freshness';
	import { cleanupCounts } from '$lib/cleanup/counts.svelte';
	import { countsKey, searchCounts } from '$lib/search/counts.svelte';
	import { searchState } from '$lib/search/searchState.svelte';
	// Imported for its effect: keeps <html data-theme> and theme-color in step with the system
	// setting and the Appearance choice (the first paint is set by app.html).
	import '$lib/stores/theme.svelte';
	import { getVersion, getConfig, setDemoMode } from '$lib/api';
	import { setLogLevel } from '$lib/utils/logger';

	import { initializeAuth } from '$lib/services/tokenRefresh';
	import { transitionNavigation } from '$lib/navigation/viewTransition';
	import { onMount, onDestroy, untrack } from 'svelte';
	import { browser } from '$app/environment';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();

	// Derive reactive values from stores for template usage
	let isAuthenticated = $derived(authStore.isAuthenticated);
	let isOnline = $derived(uiStore.isOnline);
	let appVersion = $derived(uiStore.appVersion);
	let latestVersion = $derived(uiStore.latestVersion);
	let updateDismissed = $derived(uiStore.updateDismissed);
	let canInstall = $derived(pwaInstallStore.canInstall);

	// Shell (spec #37): signed in, the phone chrome below 1024px and the sidebar with top bar from
	// 1024px up (any device kind). The login screen keeps the plain brand header at every width.
	let phoneShell = $derived(isAuthenticated && !device.isWide);
	let wideShell = $derived(isAuthenticated && device.isWide);
	let path = $derived(navPath(page.url));
	let navContext = $derived({
		deviceKind: device.kind,
		demo: getIsDemoModeExplicit(),
		printing: printerSettings.printingAvailable,
	});
	let nav = $derived(phoneNav(navContext));
	let sidebar = $derived(sidebarNav(navContext));
	let title = $derived(shell.titleOverride ?? headerTitle(path));

	// The scan router (spec #39) is the BLE scanner's only subscriber, on every screen while
	// signed in: settings and chat included.
	$effect(() => (isAuthenticated ? listenToBleScanner() : undefined));

	// The search index refreshes when the app opens and when the tab comes back after 10 minutes
	// or more (spec #41); every write the companion makes updates it on the server already.
	$effect(() => {
		if (!isAuthenticated || !browser) return;
		// The refresh reads and writes Search's state: not this effect's inputs.
		return untrack(() => watchFreshness(() => void searchState.refresh(), document));
	});

	// Lent out and Gone counts (nav entries, the More tab's dot, Home's card): read when the app
	// opens, whenever the index finished a refresh, and as a first build goes on (`countsKey`;
	// `searchState.refresh` follows the app-open refresh to its end). Item state changes refresh
	// them themselves (`changeItemState`, `refreshAfterChatTool`).
	// Derived, so a search answer with the same key doesn't re-read them.
	const countsTrigger = $derived(countsKey(searchState.status));
	$effect(() => {
		if (!isAuthenticated) {
			searchCounts.reset();
			cleanupCounts.reset();
			return;
		}
		void countsTrigger;
		// Also the Cleanup total (tab, sidebar): it follows the same index refreshes.
		untrack(() => {
			void searchCounts.refresh();
			void cleanupCounts.refresh();
		});
	});

	// Task modes (spec #39): the strip and frame while a task holds the scans. Scanning is
	// touch-only, so a mouse device never shows them.
	let task = $derived(isAuthenticated && device.isTouch ? scanRouter.activeTask : undefined);

	// A continuous camera reads for the task: it closes when the task ends (Open on a
	// warning, Done, or leaving the screen).
	let hadTask = false;
	$effect(() => {
		const hasTask = scanRouter.activeTask !== undefined;
		if (hadTask && !hasTask) cameraScan.taskEnded();
		hadTask = hasTask;
	});

	let installBannerBusy = $state(false);

	async function handleInstallBanner() {
		installBannerBusy = true;
		try {
			await pwaInstallStore.install();
		} finally {
			installBannerBusy = false;
		}
	}

	// Track if we've already shown the update toast
	let updateToastId = $state<number | null>(null);

	// Show update toast when a new version is available
	$effect(() => {
		if (latestVersion && !updateDismissed && updateToastId === null && browser) {
			updateToastId = showToast(`Update available: v${latestVersion}`, 'update', 0, {
				persistent: true,
				action: {
					label: 'View release',
					href: 'https://github.com/Duelion/homebox-companion/releases/latest',
				},
			});
		}
	});

	// Monitor toasts to detect when the update toast is dismissed
	$effect(() => {
		if (updateToastId !== null && browser) {
			const toastExists = uiStore.toasts.some((t) => t.id === updateToastId);
			if (!toastExists) {
				// Update toast was dismissed
				uiStore.setUpdateDismissed(true);
				updateToastId = null;
			}
		}
	});

	// Event handlers (stable references for cleanup)
	function handleOnline() {
		uiStore.setOnline(true);
	}

	function handleOffline() {
		uiStore.setOnline(false);
	}

	// Scroll to top after each navigation to another screen. Back and Forward keep the position
	// SvelteKit restores (Search comes back where it was), and a screen changing its own URL
	// (Search as you type) stays put.
	// Note: afterNavigate is automatically cleaned up by SvelteKit when the component unmounts
	afterNavigate((navigation) => {
		if (!browser || navigation.type === 'popstate' || sameScreen(navigation)) return;
		window.scrollTo({ top: 0, behavior: 'instant' });
	});

	function sameScreen(navigation: {
		from: { url: URL | null } | null;
		to: { url: URL | null } | null;
	}): boolean {
		// The first navigation (`enter`) has a `from` without a URL.
		const from = navigation.from?.url?.pathname;
		return from !== undefined && from === navigation.to?.url?.pathname;
	}

	// Global page transitions (progressive enhancement)
	// Uses the native View Transitions API when available; none while a screen only changes its URL.
	onNavigate((navigation) => {
		if (!browser || sameScreen(navigation)) return;
		// IMPORTANT: `transitionNavigation` binds to `document` — some browsers throw if the
		// method is called unbound. SvelteKit waits for the returned promise.
		return transitionNavigation(document, navigation);
	});

	// Fetch version on mount and register event listeners
	onMount(async () => {
		if (browser) {
			// Disable per-page "animate-in" when View Transitions are supported
			// (prevents double-animations on modern browsers; falls back cleanly elsewhere)
			if ('startViewTransition' in document) {
				document.documentElement.classList.add('vt-enabled');
			}

			// Track home-screen install availability (Android/desktop Chrome)
			pwaInstallStore.init();

			// Initialize auth (check token, refresh if needed)
			await initializeAuth();

			// Fetch groups if authenticated
			if (authStore.isAuthenticated) {
				await collectionStore.fetchGroups();
			}

			// Check online status and register listeners
			uiStore.setOnline(navigator.onLine);
			window.addEventListener('online', handleOnline);
			window.addEventListener('offline', handleOffline);

			// Fetch config, sync log level, and initialize demo mode state early
			try {
				const config = await getConfig();
				setLogLevel(config.log_level);
				setDemoMode(config.is_demo_mode, config.demo_mode_explicit);
			} catch {
				// Config fetch failed - keep default INFO level and demo mode off
			}

			// Fetch app version and check for updates
			try {
				const versionInfo = await getVersion();
				uiStore.setAppVersion(versionInfo.version);
				if (versionInfo.update_available && versionInfo.latest_version) {
					uiStore.setLatestVersion(versionInfo.latest_version);
				}
			} catch {
				uiStore.setAppVersion('unknown');
			}
		}
	});

	// Cleanup window event listeners on destroy
	onDestroy(() => {
		if (browser) {
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('offline', handleOffline);
		}
	});
</script>

<svelte:window onkeydown={isAuthenticated ? handleShortcutKeydown : undefined} />

<div class="flex min-h-dvh min-h-screen flex-col bg-oak font-interface text-ink">
	{#if phoneShell}
		<PhoneHeader {title} {path} />
	{:else if wideShell}
		<Sidebar sections={sidebar} {path} />
	{:else}
		<!-- Signed-out header: brand only. view-transition-name: header excludes it from the root page transition, preventing jitter -->
		<div
			class="fixed left-0 right-0 top-0 z-40 border-b border-card-edge bg-oak"
			style="view-transition-name: header;"
		>
			<div class="pt-safe">
				<AppContainer class="flex h-14 items-center justify-center px-lg md:justify-between">
					<a href={resolve('/login')} class="flex items-center gap-sm overflow-visible text-ink">
						<svg
							class="h-7 w-7 shrink-0 text-ink"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
							stroke-width="2"
						>
							<path
								d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
							/>
							<polyline points="3.27 6.96 12 12.01 20.73 6.96" />
							<line x1="12" y1="22.08" x2="12" y2="12" />
						</svg>
						<span class="whitespace-nowrap text-body font-extrabold"
							>Homebox <span class="font-medium text-ink-faded">Companion</span></span
						>
					</a>
				</AppContainer>
			</div>
		</div>
	{/if}

	<!-- The wide shell is a sidebar column beside the top bar and content -->
	<div class="flex min-w-0 flex-1 flex-col {wideShell ? 'ml-sidebar' : ''}">
		{#if wideShell}
			<div class="sticky top-0 z-30">
				<TopBar {title} />
				{#if task}<TaskStrip {task} />{/if}
			</div>
		{:else}
			<!-- Spacer for fixed header -->
			<div class="pt-safe h-14 shrink-0"></div>
			{#if phoneShell && task}<TaskStrip {task} class="top-below-header sticky" />{/if}
		{/if}

		<!-- Phone collection selector (below header, above content) -->
		{#if phoneShell && collectionStore.hasMultiple}
			<div class="flex justify-center border-b border-card-edge bg-oak px-lg py-sm">
				<CollectionSelector />
			</div>
		{/if}

		<!-- Main content: the phone shell centres one column and clears the tab bar. One element for
		     both shells, so signing in or out never remounts the page (a remounted page would rerun
		     its route guard and race the logout's own navigation to /login). -->
		<main class="flex-1">
			<div
				class={phoneShell
					? 'pb-tab-bar mx-auto w-full max-w-xl px-gutter pt-section'
					: wideShell && shell.fullWidth
						? 'w-full px-section py-section'
						: 'mx-auto w-full max-w-lg px-lg py-section sm:max-w-xl md:max-w-3xl'}
			>
				{@render children()}
			</div>
		</main>
	</div>

	<!-- Offline banner - positioned above bottom nav when authenticated -->
	{#if !isOnline}
		<div
			class="fixed right-0 z-40 flex items-center justify-center gap-sm border-t border-card-edge {wideShell
				? 'left-sidebar'
				: 'left-0'} bg-card-stock px-lg py-md text-body text-ink {phoneShell
				? 'bottom-nav-offset'
				: 'bottom-0'}"
		>
			<WifiOff size={16} strokeWidth={2} />
			<span>You're offline. Some features may not work.</span>
		</div>
	{/if}

	<!-- Install banner - offered once the browser signals the app can be installed -->
	{#if canInstall && isOnline}
		<div
			class="fixed right-0 z-40 flex items-center justify-center gap-md border-t border-card-edge {wideShell
				? 'left-sidebar'
				: 'left-0'} bg-card-stock px-lg py-md text-body text-ink {phoneShell
				? 'bottom-nav-offset'
				: 'bottom-0'}"
		>
			<Smartphone size={16} strokeWidth={2} class="shrink-0" />
			<span>Install Homebox Companion for full-screen, app-like access.</span>
			<button
				type="button"
				class="min-h-touch min-w-touch shrink-0 rounded-control px-sm font-semibold text-brass-ink underline hover:bg-brass-ink/10"
				onclick={handleInstallBanner}
				disabled={installBannerBusy}
			>
				Install
			</button>
			<button
				type="button"
				class="min-h-touch min-w-touch shrink-0 text-ink-faded hover:text-ink"
				onclick={() => pwaInstallStore.dismiss()}
				aria-label="Dismiss install prompt"
			>
				<X size={16} strokeWidth={2} />
			</button>
		</div>
	{/if}

	<!-- Footer with version - only shown on login page (not authenticated) -->
	{#if !isAuthenticated}
		<footer
			class="sticky bottom-0 mt-auto flex items-center justify-center gap-md bg-oak py-md text-center text-caption text-ink-faded"
		>
			{#if appVersion}
				<span>v{appVersion}</span>
			{/if}
			{#if latestVersion}
				<a
					href="https://github.com/Duelion/homebox-companion/releases/latest"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex items-center gap-xs rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-caption text-ink transition-colors hover:border-ink-pencil"
					title="Click to view release"
				>
					<Download size={12} strokeWidth={2} />
					<span>v{latestVersion}</span>
				</a>
			{/if}
			<a
				href="https://github.com/Duelion/homebox-companion"
				target="_blank"
				rel="noopener noreferrer"
				class="inline-flex items-center gap-xs transition-colors hover:text-ink"
				title="Star on GitHub"
			>
				<svg class="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 16 16">
					<path
						d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
					/>
				</svg>
				<span>Star</span>
				<svg class="h-3 w-3" fill="currentColor" viewBox="0 0 16 16">
					<path
						d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"
					/>
				</svg>
			</a>
		</footer>
	{/if}

	<!-- Phone tab bar and More sheet -->
	{#if phoneShell}
		{#if selectionBar.bar}
			<PhoneSelectionBar {...selectionBar.bar} />
		{:else}
			<TabBar {nav} {path} />
		{/if}
		<MoreSheet entries={nav.more} {path} />
	{/if}

	<!-- The full-screen camera scan (Scan button), over the shell; toasts and the flash stay above -->
	{#if isAuthenticated && cameraScan.mode}
		<ScanCamera mode={cameraScan.mode} />
	{/if}

	<!-- Crop & rotate on a fresh camera shot, over whatever took it -->
	{#if isAuthenticated}
		<CameraShotReview />
	{/if}

	<!-- The bulk runner's confirm and result sheets (spec #44) -->
	{#if isAuthenticated}
		<BulkRunSheets />
		<MergeFlowSheet flow={tagMergeFlow} />
		<MergeFlowSheet flow={locationMergeFlow} />
		<MergeRunSheet />
		<BulkPrintSheet />
	{/if}

	<!-- Toast notifications -->
	<Toast />

	<!-- Scan confirmation: the green or red frame flash -->
	<FrameFlash />
	<MoveVisitGuard />

	<!-- Session expired re-auth modal -->
	<SessionExpiredModal />
</div>
