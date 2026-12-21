<script lang="ts">
	/**
	 * Settings Page - Thin orchestrator for settings sections.
	 *
	 * This page delegates all state management and business logic to:
	 * - settingsService: Centralized state and API calls
	 * - Section components: UI rendering for each settings area
	 *
	 * Each section is a divider tab over its card or drawer. The screen title comes from the shell.
	 */
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { onMount, onDestroy } from 'svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { settingsService } from '$lib/workflows/settings.svelte';

	import AccountSection from '$lib/components/settings/AccountSection.svelte';
	import AppearanceSection from '$lib/components/settings/AppearanceSection.svelte';
	import AboutSection from '$lib/components/settings/AboutSection.svelte';
	import InstallSection from '$lib/components/settings/InstallSection.svelte';
	import FieldPrefsSection from '$lib/components/settings/FieldPrefsSection.svelte';
	import LLMProfilesSection from '$lib/components/settings/LLMProfilesSection.svelte';
	import LogsSection from '$lib/components/settings/LogsSection.svelte';
	import PrinterSection from '$lib/components/settings/PrinterSection.svelte';
	import ScannerSection from '$lib/components/settings/ScannerSection.svelte';
	import Button from '$lib/components/Button.svelte';

	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!applyRouteGuard({ auth: true })) return;

		await settingsService.initialize();
	});

	onDestroy(() => {
		// Clean up any pending timeouts
		settingsService.cleanup();
	});
</script>

<svelte:head>
	<title>Settings - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto max-w-2xl pb-section font-interface text-ink">
	{#if settingsService.errors.init}
		<div class="mb-section rounded-card border border-late-red bg-card-stock p-gutter" role="alert">
			<p class="text-section-tab font-bold text-late-red">Settings didn't load</p>
			<p class="mt-xs text-label text-ink-faded">{settingsService.errors.init}</p>
			<div class="mt-sm">
				<Button variant="line" size="sm" onclick={() => settingsService.initialize()}>
					Try again
				</Button>
			</div>
		</div>
	{/if}

	<AccountSection />
	<AppearanceSection />
	<LLMProfilesSection />
	<FieldPrefsSection />
	<ScannerSection />
	<PrinterSection />
	<InstallSection />
	<LogsSection />
	<AboutSection />
</div>
