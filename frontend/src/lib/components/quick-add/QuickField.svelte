<script lang="ts">
	import FillPill from '$lib/components/item-page/FillPill.svelte';
	import { FIELD_LABEL, FIELD_ROW } from '$lib/components/partStyles';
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
		/** One value that wraps over as many lines as it needs; it takes no line break. */
		grow?: boolean;
		placeholder?: string;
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
		grow = false,
		placeholder,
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

	/** Pasted breaks reach the box before the form turns them into spaces: put its value back. */
	function typeOneLine(box: HTMLTextAreaElement): void {
		const { selectionStart, selectionEnd } = box;
		form.type(name, box.value);
		if (box.value === field.value) return;
		box.value = field.value;
		box.setSelectionRange(selectionStart, selectionEnd);
	}
</script>

<div class="{FIELD_ROW} py-xs {wide ? 'lg:col-span-2' : ''}">
	<label for="qa-{name}" class={FIELD_LABEL}>{label}</label>
	<div class="flex min-w-0 flex-col gap-xs">
		<div class="flex flex-col items-start gap-xs lg:flex-row lg:items-center lg:gap-sm">
			{#if grow}
				<!-- The hidden copy of the text gives the grid cell its height, and the box fills it. -->
				<div class="grid w-full min-w-0 grid-cols-1 lg:flex-1">
					<span
						aria-hidden="true"
						class="{inputClass} invisible col-start-1 row-start-1 whitespace-pre-wrap break-words"
						>{field.value}&nbsp;</span
					>
					<textarea
						id="qa-{name}"
						rows="1"
						maxlength={FIELD_MAX_LENGTH[name]}
						{placeholder}
						class="{inputClass} col-start-1 row-start-1 h-full resize-none overflow-hidden break-words"
						value={field.value}
						oninput={(e) => typeOneLine(e.currentTarget)}
						onkeydown={(e) => {
							// Ctrl+Enter still reaches the view's Save.
							if (e.key === 'Enter') e.preventDefault();
						}}
					></textarea>
				</div>
			{:else if multiline}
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
