<script lang="ts">
	import FillPill from '$lib/components/item-page/FillPill.svelte';
	import { FIELD_LABEL, FIELD_LINE } from '$lib/components/partStyles';
	import {
		FIELD_LABELS,
		FIELD_MAX_LENGTH,
		type FieldName,
		type QuickAddForm,
	} from '$lib/workflows/quickAddForm.svelte';
	import SourceChip from './SourceChip.svelte';

	/**
	 * One ruled line of the Quick-add form (spec #42): label (above the value below 1024px,
	 * a column from 1024px), the typed value, its source chip when something else filled it, and the dashed pills other sources offered.
	 */
	interface Props {
		form: QuickAddForm;
		name: FieldName;
		multiline?: boolean;
		inputmode?: 'numeric' | 'decimal' | 'text';
		/** Spans both columns of the wide form. */
		wide?: boolean;
		/** Read-only input (a field that only a scan fills). */
		readonly?: boolean;
		/** The value is settled: Enter or leaving the field (Product barcode runs its lookup). */
		oncommit?: () => void;
		/** Why the typed value is no good (Product barcode's check digit); shown under the field. */
		error?: string | null;
	}

	let {
		form,
		name,
		multiline = false,
		inputmode,
		wide = false,
		readonly = false,
		oncommit,
		error = null,
	}: Props = $props();

	const field = $derived(form.field(name));
	const label = $derived(FIELD_LABELS[name]);
	const inputClass =
		'input w-full min-w-0 lg:flex-1 border-none bg-transparent px-0 font-record text-typed-entry focus:ring-0';
</script>

<div
	class="{FIELD_LINE} min-h-touch content-start items-start border-b border-ruled-line py-xs {wide
		? 'lg:col-span-2'
		: ''}"
>
	<label for="qa-{name}" class={FIELD_LABEL}>{label}</label>
	<div class="flex min-w-0 flex-col gap-xs">
		<div class="flex flex-col items-start gap-xs lg:flex-row lg:items-center lg:gap-sm">
			{#if multiline}
				<textarea
					id="qa-{name}"
					rows="3"
					maxlength={FIELD_MAX_LENGTH[name]}
					class="{inputClass} resize-y"
					value={field.value}
					oninput={(e) => form.type(name, e.currentTarget.value)}
				></textarea>
			{:else}
				<input
					id="qa-{name}"
					type="text"
					{inputmode}
					{readonly}
					maxlength={FIELD_MAX_LENGTH[name]}
					class={inputClass}
					value={field.value}
					oninput={(e) => form.type(name, e.currentTarget.value)}
					aria-invalid={error ? 'true' : undefined}
					onblur={oncommit}
					onkeydown={(e) => {
						if (e.key === 'Enter' && oncommit) {
							e.preventDefault();
							oncommit();
						}
					}}
				/>
			{/if}
			{#if field.source}<SourceChip source={field.source} />{/if}
		</div>
		{#if error}
			<p role="alert" class="text-label text-late-red">{error}</p>
		{/if}
		{#if field.pills.length > 0}
			<div class="flex flex-wrap gap-xs pb-xs">
				{#each field.pills as pill (pill.source)}
					<FillPill
						{label}
						value={pill.value}
						source={pill.source}
						onuse={() => form.usePill(name, pill.source)}
						ondismiss={() => form.dismissPill(name, pill.source)}
					/>
				{/each}
			</div>
		{/if}
	</div>
</div>
