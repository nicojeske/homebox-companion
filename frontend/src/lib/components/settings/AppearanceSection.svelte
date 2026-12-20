<script lang="ts">
	/**
	 * AppearanceSection - System / Dark / Light, remembered on this device, with a small preview
	 * of the night drawer tokens in the theme that is showing.
	 */
	import { themeStore, type ThemePreference } from '$lib/stores/theme.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';

	const OPTIONS: { value: ThemePreference; label: string }[] = [
		{ value: 'system', label: 'System' },
		{ value: 'night', label: 'Dark' },
		{ value: 'day', label: 'Light' },
	];
</script>

<section aria-labelledby="settings-appearance" class="font-interface text-ink">
	<SectionTab id="settings-appearance" label="Appearance" />
	<IndexCard lift={false}>
		<div
			class="grid grid-cols-3 gap-sm pt-xs"
			role="radiogroup"
			aria-labelledby="settings-appearance"
		>
			{#each OPTIONS as option (option.value)}
				<label
					class="flex min-h-touch cursor-pointer items-center justify-center rounded-control border border-card-edge bg-oak-raised text-section-tab text-ink transition-colors hover:border-ink-pencil has-[:checked]:border-brass-ink has-[:checked]:bg-brass-wash has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brass-ink"
				>
					<input
						type="radio"
						name="appearance"
						class="sr-only"
						value={option.value}
						checked={themeStore.preference === option.value}
						onchange={() => themeStore.setPreference(option.value)}
					/>
					{option.label}
				</label>
			{/each}
		</div>

		<p class="text-label text-ink-faded">
			System follows your device's light or dark setting. Saved on this device only.
		</p>

		<!-- Preview: the token roles in the theme showing now -->
		<div class="mt-xs rounded-control border border-card-edge bg-oak p-gutter" aria-hidden="true">
			<div
				class="rounded-card border border-card-edge bg-card-stock px-gutter pb-gutter pt-2.5 shadow-card-lift"
			>
				<div class="flex items-baseline justify-between">
					<span class="font-record text-call-number text-ink">001-044</span>
					<span class="text-caption text-ink-pencil">Tool</span>
				</div>
				<div class="mb-sm mt-xs h-[1.5px] bg-red-rule"></div>
				<p class="font-record text-typed-entry text-ink">Cordless drill</p>
				<p class="text-label text-ink-faded">Garage › Shelf 2</p>
			</div>
			<div class="mt-md flex flex-wrap items-center gap-sm">
				<span
					class="inline-flex h-9 items-center rounded-control bg-brass-fill px-md text-section-tab text-on-brass"
				>
					Action
				</span>
				<span class="text-caption text-due-blue">DUE</span>
				<span class="text-caption text-late-red">OVERDUE</span>
				<span class="text-caption text-withdrawn-grey">WITHDRAWN</span>
				<span class="text-caption text-brass-ink">Link</span>
			</div>
		</div>
	</IndexCard>
</section>
