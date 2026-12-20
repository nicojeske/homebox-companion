<script lang="ts">
	/**
	 * PrinterSection - Settings > Printer: the warnings, the Next tag number (with Homebox's
	 * hint, the server's guards and the backward-move confirm), the shared roll settings and
	 * the Test print preview. State lives in `printerSettings`; this is only the view.
	 */
	import { onMount } from 'svelte';
	import { TriangleAlert } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DrawerField from '$lib/components/DrawerField.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import TagRowPreview from '$lib/components/printer/TagRowPreview.svelte';
	import { formatAssetId } from '$lib/utils/assetId';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';

	const settings = $derived(printerSettings.state);
	const current = $derived(settings?.next_tag_number ?? null);
	const roll = $derived(printerSettings.roll);

	/** The field starts at the current number, or at Homebox's hint while unset. */
	const prefill = $derived(
		current !== null ? formatAssetId(current) : settings?.hint ? formatAssetId(settings.hint) : ''
	);
	let text = $derived(prefill);

	const unchanged = $derived(current !== null && text.trim() === formatAssetId(current));

	const backwardMessage = $derived(
		current !== null && printerSettings.pendingBackward !== null
			? `Numbers you skip back over may already be printed. The Next tag number moves from ${formatAssetId(current)} to ${formatAssetId(printerSettings.pendingBackward)}.`
			: 'Numbers you skip back over may already be printed.'
	);

	onMount(() => {
		printerSettings.load();
	});

	async function save() {
		await printerSettings.setNextTagNumberFromText(text);
	}
</script>

<section aria-labelledby="settings-printer" class="font-interface">
	<SectionTab id="settings-printer" label="Printer" />

	{#if printerSettings.loadError}
		<div class="mb-sm rounded-card border border-late-red bg-card-stock p-gutter" role="alert">
			<p class="text-body text-late-red">Printer settings didn't load.</p>
			<p class="mt-xs text-label text-ink-faded">{printerSettings.loadError}</p>
			<div class="mt-sm">
				<Button variant="line" size="sm" onclick={() => printerSettings.load()}>Try again</Button>
			</div>
		</div>
	{/if}

	{#if printerSettings.warnings.length > 0}
		<ul class="mb-sm space-y-sm" aria-label="Printer warnings">
			{#each printerSettings.warnings as warning (warning.kind)}
				<li>
					<NeedsLookNote>
						<span class="flex items-start gap-sm">
							<TriangleAlert
								size={18}
								class="mt-[2px] shrink-0 text-ink-faded"
								aria-hidden="true"
							/>
							<span>{warning.message}</span>
						</span>
					</NeedsLookNote>
				</li>
			{/each}
		</ul>
	{/if}

	<IndexCard lift={false} title="Next tag number">
		{#snippet aside()}
			{#if current !== null}
				<span class="shrink-0 font-record text-call-number text-ink">{formatAssetId(current)}</span>
			{:else if settings}
				<span class="shrink-0 text-caption text-ink-pencil">Not set</span>
			{/if}
		{/snippet}

		<form
			class="pt-xs"
			onsubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<label for="next-tag-number" class="label">
				The number the next printed tag gets: your last pre-printed sheet's number + 1.
			</label>
			<div class="flex items-start gap-sm">
				<input
					id="next-tag-number"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					spellcheck="false"
					placeholder="001-281"
					bind:value={text}
					disabled={!settings}
					aria-invalid={printerSettings.saveError ? 'true' : undefined}
					aria-describedby="next-tag-number-hint{printerSettings.saveError
						? ' next-tag-number-error'
						: ''}"
					class="input font-record {printerSettings.saveError ? 'input-error' : ''}"
				/>
				<div class="shrink-0">
					<Button
						type="submit"
						variant="line"
						disabled={!settings || unchanged || text.trim() === ''}
						loading={printerSettings.saving}
					>
						{current === null ? 'Set' : 'Save'}
					</Button>
				</div>
			</div>
			{#if printerSettings.saveError}
				<p id="next-tag-number-error" class="mt-xs text-label text-late-red" role="alert">
					{printerSettings.saveError}
				</p>
			{/if}
			<p id="next-tag-number-hint" class="mt-xs text-caption font-normal text-ink-pencil">
				{#if !settings}
					Loading…
				{:else if settings.hint === null}
					Homebox couldn't be read, so there is no suggestion.
				{:else if settings.hint === 1}
					Homebox holds no tag numbers yet. Suggested: {formatAssetId(settings.hint)}.
				{:else}
					Homebox's highest tag number is {formatAssetId(settings.hint - 1)}. Suggested: {formatAssetId(
						settings.hint
					)}.
				{/if}
			</p>
		</form>
	</IndexCard>

	<div class="mt-sm">
		<DrawerList ariaLabel="Roll settings">
			<DrawerField label="X-offset" value="{roll.x_offset} dots" />
			<DrawerField label="Gap" value="{roll.gap} dots" />
			<DrawerField label="Row height" value="{roll.row_height} dots" />
			<DrawerField label="Density" value="{roll.density} of 15" />
			<DrawerField label="Speed" value={String(roll.speed)} />
			<DrawerField label="Test print preview">
				<TagRowPreview roll={printerSettings.rollGeometry} />
				<span class="mt-xs block font-interface text-label font-normal text-ink-faded">
					The sample tag 000-000 with the label frames. It is never a real number.
				</span>
			</DrawerField>
		</DrawerList>
	</div>
</section>

<ConfirmDialog
	open={printerSettings.pendingBackward !== null}
	title="Move the Next tag number back?"
	message={backwardMessage}
	confirmLabel="Move back"
	onConfirm={() => printerSettings.confirmBackward()}
	onCancel={() => printerSettings.cancelBackward()}
/>
