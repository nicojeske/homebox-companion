<script lang="ts">
	/**
	 * PrinterSection - Settings > Printer: this browser's printer (Set up, name and transport,
	 * Forget, Test print), the warnings, the Next tag number (with Homebox's hint, the server's
	 * guards and the backward-move confirm), the shared roll settings and the Test print
	 * preview. State lives in `printerDevice` (per browser) and `printerSettings` (shared);
	 * this is only the view.
	 */
	import { onMount, tick } from 'svelte';
	import { TriangleAlert } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DrawerField from '$lib/components/DrawerField.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import TagNumberText from '$lib/components/TagNumberText.svelte';
	import TagRowPreview from '$lib/components/printer/TagRowPreview.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { DEFAULT_ROLL_SETTINGS, ROLL_FIELDS, ROLL_KEYS } from '$lib/printer/rollGeometry';
	import { formatAssetId } from '$lib/utils/assetId';
	import { printerDevice } from '$lib/workflows/printerDevice.svelte';
	import { tagPrint } from '$lib/workflows/tagPrint.svelte';
	import {
		PRINTING_NEEDS_CHROME,
		RollSettingsForm,
		printerSettings,
	} from '$lib/workflows/printerSettings.svelte';

	const settings = $derived(printerSettings.state);
	const current = $derived(settings?.next_tag_number ?? null);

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

	let nextTagInput = $state<HTMLInputElement>();

	onMount(async () => {
		await printerSettings.load();
		// A link to the field (`/settings#next-tag-number`): the input takes focus once it is usable.
		if (window.location.hash !== '#next-tag-number') return;
		await tick();
		nextTagInput?.scrollIntoView({ block: 'center' });
		nextTagInput?.focus({ preventScroll: true });
	});

	const paired = $derived(printerDevice.paired);
	const batteryNote = $derived(
		printerDevice.battery ? ` · battery ${printerDevice.battery.percent}%` : ''
	);

	async function testPrint() {
		if (await printerDevice.testPrint()) showToast('Test print sent to the printer', 'success');
	}

	async function rulerPrint() {
		if (await printerDevice.rulerPrint()) showToast('Ruler print sent to the printer', 'success');
	}

	const rollForm = new RollSettingsForm(printerSettings);

	async function save() {
		await printerSettings.setNextTagNumberFromText(text);
	}
</script>

<section aria-labelledby="settings-printer" class="font-interface">
	<SectionTab id="settings-printer" label="Printer" />

	<div class="mb-sm">
		<IndexCard lift={false} title="This browser's printer">
			{#snippet aside()}
				{#if paired}
					<span class="shrink-0 font-record text-call-number text-ink">{paired.name}</span>
				{:else if printerSettings.printingAvailable}
					<span class="shrink-0 text-caption text-ink-pencil">Not set up</span>
				{/if}
			{/snippet}

			{#if !printerSettings.printingAvailable}
				<p class="pt-xs text-label text-ink-faded">{PRINTING_NEEDS_CHROME}</p>
			{:else}
				<p class="pt-xs text-label text-ink-faded">
					{#if paired}
						Set up in this browser over {printerDevice.transportLabel}{batteryNote}.
					{:else if printerDevice.transport === 'web-bluetooth'}
						No printer is set up in this browser. Turn the M110 on, then choose it here; this
						browser reaches it over {printerDevice.transportLabel}.
					{:else}
						No printer is set up in this browser. Pair the M110 in the system's Bluetooth settings,
						then choose it here; this browser reaches it over {printerDevice.transportLabel}.
					{/if}
				</p>
				<div class="mt-sm flex flex-wrap items-center gap-sm">
					<Button
						variant="line"
						size="sm"
						onclick={() => printerDevice.setUp()}
						disabled={printerDevice.busy === 'printing'}
						loading={printerDevice.busy === 'setting-up'}
					>
						{paired ? 'Change printer' : 'Set up'}
					</Button>
					<Button
						variant="line"
						size="sm"
						onclick={testPrint}
						disabled={printerDevice.busy === 'setting-up'}
						loading={printerDevice.busy === 'printing'}
					>
						Test print
					</Button>
					<Button
						variant="line"
						size="sm"
						onclick={rulerPrint}
						disabled={printerDevice.busy !== null}
						loading={printerDevice.busy === 'printing'}
					>
						Ruler print
					</Button>
					{#if tagPrint.lastPrint}
						<Button
							variant="line"
							size="sm"
							onclick={() => tagPrint.reprintLast().catch(() => {})}
							disabled={printerDevice.busy !== null}
						>
							Reprint last
						</Button>
					{/if}
					{#if paired}
						<Button
							variant="text"
							size="sm"
							onclick={() => printerDevice.forget()}
							disabled={printerDevice.busy !== null}
						>
							Forget
						</Button>
					{/if}
				</div>
				{#if printerDevice.error}
					<p class="mt-xs text-label text-late-red" role="alert">{printerDevice.error}</p>
				{/if}
			{/if}
		</IndexCard>
	</div>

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
								class="mt-hairline shrink-0 text-ink-faded"
								aria-hidden="true"
							/>
							<span><TagNumberText text={warning.message} /></span>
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
					bind:this={nextTagInput}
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
					<TagNumberText text={printerSettings.saveError} />
				</p>
			{/if}
			<p id="next-tag-number-hint" class="mt-xs text-caption font-normal text-ink-pencil">
				{#if !settings}
					Loading…
				{:else if settings.hint === null}
					Homebox couldn't be read, so there is no suggestion.
				{:else if settings.hint === 1}
					<TagNumberText
						text="Homebox holds no tag numbers yet. Suggested: {formatAssetId(settings.hint)}."
					/>
				{:else}
					<TagNumberText
						text="Homebox's highest tag number is {formatAssetId(
							settings.hint - 1
						)}. Suggested: {formatAssetId(settings.hint)}."
					/>
				{/if}
			</p>
		</form>
	</IndexCard>

	<div class="mt-sm">
		<IndexCard lift={false} title="Roll settings">
			<form
				class="pt-xs"
				aria-label="Roll settings"
				onsubmit={(e) => {
					e.preventDefault();
					rollForm.save();
				}}
			>
				<p class="text-label text-ink-faded">
					Shared by every device: the next print and Test print use them. After a new roll or
					printer, Ruler print shows where the labels sit on the head.
				</p>
				<ul class="mt-sm space-y-sm">
					{#each ROLL_KEYS as key (key)}
						{@const field = ROLL_FIELDS[key]}
						{@const error = rollForm.error(key)}
						<li>
							<label for="roll-{key}" class="label">{field.label}</label>
							<div class="flex items-center gap-sm">
								<input
									id="roll-{key}"
									type="text"
									inputmode="numeric"
									autocomplete="off"
									spellcheck="false"
									value={rollForm.text(key)}
									oninput={(e) => rollForm.edit(key, e.currentTarget.value)}
									disabled={!settings}
									aria-invalid={error ? 'true' : undefined}
									aria-describedby="roll-{key}-hint"
									class="input min-w-0 flex-1 font-interface {error ? 'input-error' : ''}"
								/>
								<span class="shrink-0 text-caption text-ink-pencil">{field.unit}</span>
								<Button
									variant="text"
									size="sm"
									onclick={() => rollForm.useDefault(key)}
									disabled={!settings || rollForm.isDefault(key)}
								>
									<span class="whitespace-nowrap">Default {DEFAULT_ROLL_SETTINGS[key]}</span><span
										class="sr-only"
									>
										for {field.label}</span
									>
								</Button>
							</div>
							<p
								id="roll-{key}-hint"
								class="mt-xs text-caption font-normal {error ? 'text-late-red' : 'text-ink-pencil'}"
								role={error ? 'alert' : undefined}
							>
								{error ?? `${field.min} to ${field.max}`}
							</p>
						</li>
					{/each}
				</ul>
				{#if printerSettings.rollError}
					<p class="mt-xs text-label text-late-red" role="alert">{printerSettings.rollError}</p>
				{/if}
				<div class="mt-sm flex flex-wrap items-center gap-sm">
					<Button
						type="submit"
						variant="line"
						disabled={!settings || !rollForm.dirty || !rollForm.valid}
						loading={printerSettings.rollSaving}
					>
						Save roll settings
					</Button>
					<Button
						variant="text"
						onclick={() => rollForm.reset()}
						disabled={!settings ||
							(rollForm.savedAreDefaults && !rollForm.dirty) ||
							printerSettings.rollSaving}
					>
						Reset to defaults
					</Button>
				</div>
			</form>
		</IndexCard>
	</div>

	<div class="mt-sm">
		<DrawerList ariaLabel="Test print preview">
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
