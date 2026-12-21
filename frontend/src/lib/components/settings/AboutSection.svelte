<script lang="ts">
	/**
	 * AboutSection - Version info, config details, and update checking, as a drawer of key and
	 * value rows. The Search row says whether Maybe you meant is on, and why not when it is off
	 * (`HBC_SEARCH_SEMANTIC=false`, or an embedding model that failed to load).
	 */
	import { uiStore } from '$lib/stores/ui.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { RefreshCw, Github, ChevronDown, ExternalLink } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerField from '$lib/components/DrawerField.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	const service = settingsService;

	/** A brass text link (tappable, so brass), in the interface face. */
	const LINK = `inline-flex min-h-touch items-center gap-xs rounded-control font-interface text-label font-semibold text-brass-ink underline-offset-2 hover:underline ${FOCUS_RING}`;
</script>

<section aria-labelledby="settings-about" class="font-interface">
	<SectionTab id="settings-about" label="About" />
	<DrawerList>
		<DrawerField label="Version">
			<span class="block">{uiStore.appVersion || 'Loading…'}</span>
			{#if service.updateAvailable && service.latestVersion}
				<a
					href="https://github.com/Duelion/homebox-companion/releases/latest"
					target="_blank"
					rel="noopener noreferrer"
					class="{LINK} min-h-0"
					title="View the release"
				>
					v{service.latestVersion} available
					<ExternalLink size={14} />
				</a>
			{:else if service.updateCheckDone}
				<span class="block font-interface text-label font-normal text-ink-faded">Up to date</span>
			{/if}
			{#snippet action()}
				<Button
					variant="text"
					size="sm"
					onclick={() => service.checkForUpdates()}
					disabled={service.isLoading.updateCheck}
					loading={service.isLoading.updateCheck}
				>
					{#if !service.isLoading.updateCheck}<RefreshCw size={14} />{/if}
					Check
				</Button>
			{/snippet}
		</DrawerField>

		{#if service.config?.search_semantic}
			{@const semantic = service.config.search_semantic}
			<DrawerField label="Search">
				<span class="block" data-testid="semantic-search">
					{semantic.available ? 'Maybe you meant is on' : 'Maybe you meant is off'}
				</span>
				{#if !semantic.available && semantic.reason}
					<span class="block font-interface text-label font-normal text-ink-faded"
						>{semantic.reason}</span
					>
				{/if}
			</DrawerField>
		{/if}

		<DrawerField label="Source">
			<a
				href="https://github.com/Duelion/homebox-companion"
				target="_blank"
				rel="noopener noreferrer"
				class={LINK}
			>
				<Github size={16} />
				View on GitHub
				<ExternalLink size={14} />
			</a>
		</DrawerField>

		{#if service.showAboutDetails}
			{#if service.config}
				<DrawerField label="Homebox URL">
					<span class="flex min-w-0 flex-wrap items-center gap-sm">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- External URL, not an app route -->
						<a
							href={service.config.homebox_url}
							target="_blank"
							rel="noopener noreferrer"
							class="min-w-0 truncate text-ink underline-offset-2 hover:underline {FOCUS_RING}"
							title={service.config.homebox_url}
						>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
							{service.config.homebox_url}
						</a>
						{#if service.config.is_demo_mode}
							<span
								class="shrink-0 rounded-tag border border-card-edge bg-oak-raised px-[6px] font-interface text-caption text-ink-faded"
							>
								Demo
							</span>
						{/if}
					</span>
				</DrawerField>
				<DrawerField label="AI model" value={service.config.llm_model} />
				<DrawerField label="Image quality">
					<span class="capitalize">{service.config.image_quality}</span>
				</DrawerField>
			{:else if service.isLoading.config}
				<li class="flex min-h-[46px] items-center justify-center">
					<span
						class="h-5 w-5 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
						role="status"
						aria-label="Loading"
					></span>
				</li>
			{/if}
		{/if}

		<li>
			<button
				type="button"
				class="flex min-h-[46px] w-full items-center gap-sm rounded-control text-left text-label text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
				onclick={() => (service.showAboutDetails = !service.showAboutDetails)}
				aria-expanded={service.showAboutDetails}
			>
				<span class="flex-1">{service.showAboutDetails ? 'Hide details' : 'Show details'}</span>
				<ChevronDown
					class="text-ink-pencil transition-transform {service.showAboutDetails
						? 'rotate-180'
						: ''}"
					size={16}
				/>
			</button>
		</li>
	</DrawerList>

	{#if service.errors.updateCheck}
		<p class="mt-sm text-label text-late-red">{service.errors.updateCheck}</p>
	{/if}
	<p class="mt-sm text-label text-ink-pencil">Enjoying the app? Give it a star on GitHub.</p>
</section>
