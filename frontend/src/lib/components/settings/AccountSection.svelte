<script lang="ts">
	/**
	 * AccountSection - Who is signed in (typed on the card's head line) and Sign out.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { LogOut } from 'lucide-svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { resetLocationState } from '$lib/stores/locations.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { auth } from '$lib/api/auth';
	import { authLogger as log } from '$lib/utils/logger';
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';

	async function handleLogout() {
		// Invalidate token on the Homebox server (best-effort)
		try {
			await auth.logout();
		} catch (e) {
			log.warn('Server-side logout failed, proceeding with local cleanup', e);
		}

		void shelfSession.discard();
		resetLocationState();
		settingsService.reset();
		authStore.logout();
		goto(resolve('/login'));
	}
</script>

<section aria-labelledby="settings-account" class="font-interface">
	<SectionTab id="settings-account" label="Account" flush />
	<IndexCard lift={false}>
		{#snippet head()}
			{#if authStore.email}
				<span class="min-w-0 truncate font-record text-typed-entry text-ink">{authStore.email}</span
				>
			{:else}
				<span class="text-section-tab font-bold">Homebox account</span>
			{/if}
		{/snippet}
		{#snippet aside()}
			<span class="shrink-0 text-caption text-ink-pencil">Signed in</span>
		{/snippet}

		{#if authStore.isStaticAuth}
			<p class="text-label text-ink-faded">Signed in with the server's Homebox API key.</p>
		{:else}
			<div class="flex items-center justify-between gap-md pt-xs">
				<p class="text-label text-ink-faded">Signed in to Homebox on this device.</p>
				<div class="shrink-0">
					<Button variant="line" onclick={handleLogout}>
						<LogOut size={16} />
						<span class="whitespace-nowrap">Sign out</span>
					</Button>
				</div>
			</div>
		{/if}
	</IndexCard>
</section>
