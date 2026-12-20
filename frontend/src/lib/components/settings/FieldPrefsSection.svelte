<script lang="ts">
	/**
	 * FieldPrefsSection - AI output configuration and field customizations, as one drawer of
	 * disclosure rows:
	 *   1. General (Output Language, Default Tag, Naming Examples)
	 *   2. Default fields (per-field AI instructions with individual reset)
	 *   3. Custom fields (user-defined Homebox fields)
	 *   4. Prompt preview
	 * and one Save for all of it.
	 */

	import {
		SlidersHorizontal,
		Check,
		Info,
		ChevronDown,
		RotateCcw,
		Eye,
		Maximize2,
		Plus,
		Trash2,
		Layers,
		Pencil,
		Settings2,
	} from 'lucide-svelte';
	import { settingsService, FIELD_META } from '$lib/workflows/settings.svelte';

	import Button from '$lib/components/Button.svelte';
	import FullscreenPanel from '$lib/components/FullscreenPanel.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING, type PartIcon } from '$lib/components/partStyles';

	const service = settingsService;

	// Local UI states
	let promptFullscreen = $state(false);
	let editingFieldIndex = $state<number | null>(null);

	// Derived: count of overridden default fields
	const overriddenFieldCount = $derived(
		FIELD_META.filter((f) => service.fieldPrefs[f.key] !== null).length
	);

	// Derived: count of overridden general settings
	const overriddenGeneralCount = $derived(
		[
			service.fieldPrefs.output_language,
			service.fieldPrefs.default_tag_id,
			service.fieldPrefs.naming_examples,
		].filter((v) => v !== null).length
	);

	const ICON_BUTTON = 'btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50';
</script>

{#snippet disclosure(
	label: string,
	Icon: PartIcon,
	open: boolean,
	onclick: () => void,
	count?: number,
	busy = false
)}
	<button
		type="button"
		class="flex min-h-button-primary w-full items-center gap-md rounded-control text-left transition-colors disabled:cursor-wait {FOCUS_RING}"
		{onclick}
		disabled={busy}
		aria-expanded={open}
	>
		<Icon size={18} class="shrink-0 text-ink-faded" />
		<span class="flex flex-1 items-baseline gap-sm text-section-tab font-bold text-ink">
			{label}
			{#if count}
				<span class="text-caption font-medium text-ink-faded" title="Changed from the default"
					>{count}</span
				>
			{/if}
		</span>
		{#if busy}
			<span
				class="h-4 w-4 shrink-0 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
				role="status"
				aria-label="Loading"
			></span>
		{:else}
			<ChevronDown
				class="shrink-0 text-ink-pencil transition-transform {open ? 'rotate-180' : ''}"
				size={18}
			/>
		{/if}
	</button>
{/snippet}

{#snippet resetButton(onclick: () => void)}
	<Button variant="text" size="sm" {onclick}>
		<RotateCcw size={14} />
		Reset
	</Button>
{/snippet}

<section aria-labelledby="settings-ai-output" class="font-interface text-ink">
	<SectionTab id="settings-ai-output" label="AI output" />
	<p class="mb-sm text-label text-ink-faded">
		How the AI writes item data. Leave a field empty to use the default.
	</p>

	{#if service.isLoading.fieldPrefs}
		<div
			class="flex min-h-button-primary items-center gap-sm rounded-card border border-card-edge bg-card-stock px-gutter text-label text-ink-faded"
		>
			<span
				class="h-4 w-4 rounded-round border-2 border-card-edge border-t-ink-faded motion-safe:animate-spin"
				aria-hidden="true"
			></span>
			<span role="status">Loading preferences…</span>
		</div>
	{:else}
		{#if service.errors.fieldPrefs}
			<p
				class="mb-sm rounded-control border border-late-red bg-oak-raised p-md text-label text-late-red"
				role="alert"
			>
				{service.errors.fieldPrefs}
			</p>
		{/if}

		<ul
			class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-gutter"
		>
			<!-- GENERAL (Output Language, Default Tag, Naming Examples) -->
			<li>
				{@render disclosure(
					'General',
					Settings2,
					service.showGeneralSettings,
					() => service.toggleGeneralSettings(),
					overriddenGeneralCount
				)}

				{#if service.showGeneralSettings}
					<div class="space-y-lg pb-gutter">
						<!-- Output Language -->
						<div class="space-y-xs">
							<div class="flex min-h-touch items-center justify-between gap-sm">
								<label for="output_language" class="text-section-tab font-bold"
									>Output language</label
								>
								{#if service.fieldPrefs.output_language}
									{@render resetButton(() => service.resetSingleFieldPref('output_language'))}
								{/if}
							</div>
							<p class="text-label text-ink-faded">
								The language the AI uses for item names, descriptions and notes.
							</p>
							<input
								type="text"
								id="output_language"
								value={service.fieldPrefs.output_language || ''}
								oninput={(e) => service.updateFieldPref('output_language', e.currentTarget.value)}
								placeholder={service.effectiveDefaults
									? service.effectiveDefaults.output_language
									: 'Loading...'}
								class="input"
							/>
							<p
								class="flex items-start gap-sm rounded-control border border-dashed border-ink-pencil p-sm text-label text-ink-faded"
							>
								<Info class="mt-px shrink-0" size={16} />
								<span>
									Write the field instructions below in English. Only the AI's output uses this
									language.
								</span>
							</p>
						</div>

						<!-- Default Tag -->
						<div class="space-y-xs">
							<div class="flex min-h-touch items-center justify-between gap-sm">
								<label for="default_tag" class="text-section-tab font-bold">Default tag</label>
								{#if service.fieldPrefs.default_tag_id}
									{@render resetButton(() => service.resetSingleFieldPref('default_tag_id'))}
								{/if}
							</div>
							<p class="text-label text-ink-faded">
								Every item added through Homebox Companion gets this tag, so you can find them in
								Homebox.
							</p>
							<select
								id="default_tag"
								value={service.fieldPrefs.default_tag_id || ''}
								onchange={(e) => service.updateFieldPref('default_tag_id', e.currentTarget.value)}
								class="input"
							>
								<option value="">No default tag</option>
								{#each service.availableTags as tag (tag.id)}
									<option value={tag.id}>
										{tag.name}{service.effectiveDefaults?.default_tag_id === tag.id
											? ' (env default)'
											: ''}
									</option>
								{/each}
							</select>
						</div>

						<!-- Naming Examples -->
						<div class="space-y-xs">
							<div class="flex min-h-touch items-center justify-between gap-sm">
								<label for="naming_examples" class="text-section-tab font-bold"
									>Naming examples</label
								>
								{#if service.fieldPrefs.naming_examples}
									{@render resetButton(() => service.resetSingleFieldPref('naming_examples'))}
								{/if}
							</div>
							<p class="text-label text-ink-faded">
								Comma-separated examples that show the AI how to format item names.
							</p>
							<textarea
								id="naming_examples"
								value={service.fieldPrefs.naming_examples || ''}
								oninput={(e) => service.updateFieldPref('naming_examples', e.currentTarget.value)}
								placeholder={service.effectiveDefaults?.naming_examples || 'No default'}
								rows="2"
								class="input resize-none"
							></textarea>
						</div>
					</div>
				{/if}
			</li>

			<!-- DEFAULT FIELDS (per-field AI instructions) -->
			<li>
				{@render disclosure(
					'Default fields',
					SlidersHorizontal,
					service.showDefaultFields,
					() => service.toggleDefaultFields(),
					overriddenFieldCount
				)}

				{#if service.showDefaultFields}
					<div class="grid gap-md pb-gutter sm:grid-cols-2">
						{#each FIELD_META as field (field.key)}
							<div class="space-y-xs">
								<div class="flex min-h-touch items-center justify-between gap-sm">
									<label for={field.key} class="text-section-tab font-bold">
										{field.label}
									</label>
									{#if service.fieldPrefs[field.key]}
										{@render resetButton(() => service.resetSingleFieldPref(field.key))}
									{/if}
								</div>
								<textarea
									id={field.key}
									value={service.fieldPrefs[field.key] || ''}
									oninput={(e) => service.updateFieldPref(field.key, e.currentTarget.value)}
									placeholder={service.effectiveDefaults?.[field.key] || 'No default'}
									rows="1"
									class="input resize-none"
									onfocus={(e) => {
										e.currentTarget.rows = 3;
									}}
									onblur={(e) => {
										e.currentTarget.rows = 1;
									}}
								></textarea>
							</div>
						{/each}
					</div>
				{/if}
			</li>

			<!-- CUSTOM FIELDS -->
			<li>
				{@render disclosure(
					'Custom fields',
					Layers,
					service.showCustomFields,
					() => service.toggleCustomFields(),
					service.customFieldDefs.length
				)}

				{#if service.showCustomFields}
					<div class="space-y-md pb-gutter">
						<p class="text-label text-ink-faded">
							Custom Homebox fields the AI fills in during detection. Each needs its name as shown
							in Homebox and an instruction for the AI.
						</p>

						{#if service.customFieldDefs.length > 0}
							<div class="grid gap-md sm:grid-cols-2">
								{#each service.customFieldDefs as field, i (i)}
									{#if editingFieldIndex === i}
										<!-- Edit mode: inline name + instruction inputs (the selected wash) -->
										<div
											class="space-y-sm rounded-control border border-brass-ink bg-brass-wash p-md"
										>
											<div class="flex items-center justify-between">
												<span class="text-caption text-ink-faded">Editing</span>
												<div class="-mr-sm flex items-center">
													<button
														type="button"
														class={ICON_BUTTON}
														title="Done editing"
														aria-label="Done editing"
														onclick={() => (editingFieldIndex = null)}
													>
														<Check size={18} />
													</button>
													<button
														type="button"
														class="{ICON_BUTTON} hover:text-late-red"
														title="Remove field"
														aria-label="Remove field"
														onclick={() => {
															service.removeCustomField(i);
															editingFieldIndex = null;
														}}
													>
														<Trash2 size={18} />
													</button>
												</div>
											</div>
											<input
												type="text"
												value={field.name}
												oninput={(e) =>
													service.updateCustomFieldProp(i, 'name', e.currentTarget.value)}
												placeholder="Field name (e.g. Storage Location)"
												aria-label="Field name"
												class="input"
											/>
											<textarea
												value={field.ai_instruction}
												oninput={(e) =>
													service.updateCustomFieldProp(i, 'ai_instruction', e.currentTarget.value)}
												placeholder="AI instruction (e.g. Where this item should be stored)"
												aria-label="AI instruction"
												rows="3"
												class="input resize-none"
											></textarea>
										</div>
									{:else}
										<!-- Display mode: matches the Default fields pattern -->
										<div class="space-y-xs">
											<div class="flex min-h-touch items-center justify-between gap-sm">
												<label for="custom-field-{i}" class="text-section-tab font-bold">
													{field.name || 'Untitled field'}
												</label>
												<div class="-mr-sm flex items-center">
													<button
														type="button"
														class={ICON_BUTTON}
														title="Edit field"
														aria-label="Edit field"
														onclick={() => (editingFieldIndex = i)}
													>
														<Pencil size={18} />
													</button>
													<button
														type="button"
														class="{ICON_BUTTON} hover:text-late-red"
														title="Remove field"
														aria-label="Remove field"
														onclick={() => {
															service.removeCustomField(i);
															if (editingFieldIndex !== null && i < editingFieldIndex) {
																editingFieldIndex--;
															}
														}}
													>
														<Trash2 size={18} />
													</button>
												</div>
											</div>
											<textarea
												id="custom-field-{i}"
												value={field.ai_instruction}
												oninput={(e) =>
													service.updateCustomFieldProp(i, 'ai_instruction', e.currentTarget.value)}
												placeholder="AI instruction for this field"
												rows="1"
												class="input resize-none"
												onfocus={(e) => {
													e.currentTarget.rows = 3;
												}}
												onblur={(e) => {
													e.currentTarget.rows = 1;
												}}
											></textarea>
										</div>
									{/if}
								{/each}
							</div>
						{/if}

						<Button
							variant="text"
							size="sm"
							onclick={() => {
								service.addCustomField();
								editingFieldIndex = service.customFieldDefs.length - 1;
							}}
						>
							<Plus size={16} />
							Add field
						</Button>
					</div>
				{/if}
			</li>

			<!-- PROMPT PREVIEW -->
			<li>
				{@render disclosure(
					service.isLoading.promptPreview ? 'Writing the preview…' : 'Preview the AI prompt',
					Eye,
					service.showPromptPreview,
					() => service.togglePromptPreview(),
					undefined,
					service.isLoading.promptPreview
				)}

				{#if service.showPromptPreview && service.promptPreview}
					<div class="space-y-sm pb-gutter">
						<div class="flex items-center justify-between">
							<span class="text-label text-ink-faded">System prompt</span>
							<button
								type="button"
								class="btn-icon-touch -mr-sm"
								onclick={() => (promptFullscreen = true)}
								title="Full screen"
								aria-label="View prompt full screen"
							>
								<Maximize2 size={20} />
							</button>
						</div>
						<pre
							class="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-control border border-card-edge bg-oak p-md font-record text-guide-word text-ink-faded">{service.promptPreview}</pre>
						<p class="text-caption font-normal text-ink-pencil">
							What the AI sees when it looks at your photos. The tags shown are examples; your
							Homebox tags are used.
						</p>
					</div>
				{/if}
			</li>
		</ul>

		<!-- ONE SAVE (persists all of the above) -->
		<div class="pt-md">
			<Button
				variant="primary"
				full
				onclick={() => service.saveFieldPrefs()}
				loading={service.saveState === 'saving'}
				disabled={service.saveState === 'saving' || service.saveState === 'success'}
			>
				{#if service.saveState === 'saving'}
					<span>Saving…</span>
				{:else if service.saveState === 'success'}
					<Check size={18} />
					<span>Saved</span>
				{:else}
					<span>Save AI output settings</span>
				{/if}
			</Button>
		</div>
	{/if}
</section>

<!-- Fullscreen Prompt Preview -->
<FullscreenPanel
	bind:open={promptFullscreen}
	title="AI system prompt"
	subtitle="What the AI sees when it looks at your photos"
	onclose={() => (promptFullscreen = false)}
>
	{#snippet icon()}
		<Eye size={20} />
	{/snippet}

	<pre
		class="whitespace-pre-wrap break-words font-record text-label leading-relaxed text-ink-faded">{service.promptPreview}</pre>
</FullscreenPanel>
