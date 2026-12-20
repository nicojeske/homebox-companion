<script lang="ts">
	/**
	 * InstallSection - Home screen install prompt and status.
	 */
	import { Check } from 'lucide-svelte';
	import { pwaInstallStore } from '$lib/stores/pwaInstall.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';

	let installing = $state(false);

	async function handleInstall() {
		installing = true;
		try {
			const outcome = await pwaInstallStore.install();
			if (outcome === 'dismissed') {
				showToast('Install dismissed', 'info');
			}
		} finally {
			installing = false;
		}
	}
</script>

<section aria-labelledby="settings-install" class="font-interface">
	<SectionTab id="settings-install" label="Install" />
	<IndexCard lift={false}>
		{#if pwaInstallStore.isStandalone}
			<div class="flex min-h-touch items-center justify-between gap-md">
				<span class="text-body text-ink">Home screen app</span>
				<span class="inline-flex items-center gap-xs text-label font-semibold text-ink">
					<Check size={16} />
					Installed
				</span>
			</div>
		{:else if pwaInstallStore.isInstallable}
			<p class="text-body text-ink">
				Install Homebox Companion on this device for a full-screen, app-like experience.
			</p>
			<div class="pt-xs">
				<Button variant="primary" full onclick={handleInstall} loading={installing}>
					Install app
				</Button>
			</div>
		{:else}
			<p class="text-label text-ink-faded">
				Not available for install in this browser. On Android Chrome, use the ⋮ menu and choose
				"Install app". On iOS Safari, use Share &rarr; Add to Home Screen.
			</p>
		{/if}
	</IndexCard>
</section>
