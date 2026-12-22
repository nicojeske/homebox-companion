<script lang="ts">
	import { onMount } from 'svelte';
	import { Check } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { device } from '$lib/stores/device.svelte';
	import type { ItemRow } from '$lib/utils/itemRows';

	/**
	 * The input of an open inline row (spec #40, Item page > Details): the row's value in an input
	 * (a text area for multi-line rows, Yes / No for Insured and boolean fields), Save (✓) and Cancel, and the save
	 * error under it. Enter saves (Ctrl+Enter or Cmd+Enter in a text area), Esc cancels (a hint
	 * says so on mouse devices). Used by
	 * the Details rows and the card's name; the save itself is the page workflow's `saveRow`.
	 */
	interface Props {
		row: ItemRow;
		/** Why the last save was refused or failed. */
		error?: string | null;
		saving?: boolean;
		/** Classes for the input, e.g. the card name's type size. */
		inputClass?: string;
		onsave: (value: string) => void;
		oncancel: () => void;
	}

	let { row, error = null, saving = false, inputClass = '', onsave, oncancel }: Props = $props();

	/** The input starts from the row's value once; later reloads of the item keep the typing. */
	function initialValue(): string {
		if (row.kind === 'insured' || row.kind === 'yesNo') return row.value === 'Yes' ? 'Yes' : 'No';
		return row.value;
	}

	let value = $state(initialValue());
	let field = $state<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);

	const multiline = $derived(row.kind === 'multiline');
	const errorId = $derived(`row-error-${row.key}`);

	onMount(() => {
		field?.focus();
		if (field instanceof HTMLInputElement) field.select();
	});

	function save(): void {
		if (!saving) onsave(value);
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			oncancel();
		} else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			save();
		}
	}

	const fieldClass = $derived(
		`input min-w-0 flex-1 font-record text-typed-entry ${error ? 'input-error' : ''} ${inputClass}`
	);
</script>

<div class="flex flex-col gap-xs py-sm">
	<div class="flex items-start gap-sm">
		{#if multiline}
			<textarea
				bind:this={field}
				bind:value
				{onkeydown}
				rows="3"
				class="{fieldClass} resize-y"
				aria-label={row.label}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? errorId : undefined}
				disabled={saving}
			></textarea>
		{:else if row.kind === 'insured' || row.kind === 'yesNo'}
			<select
				bind:this={field}
				bind:value
				{onkeydown}
				class={fieldClass}
				aria-label={row.label}
				disabled={saving}
			>
				<option value="Yes">Yes</option>
				<option value="No">No</option>
			</select>
		{:else}
			<input
				bind:this={field}
				bind:value
				{onkeydown}
				type="text"
				inputmode={row.kind === 'quantity' || row.kind === 'barcode' || row.kind === 'number'
					? 'numeric'
					: row.kind === 'price'
						? 'decimal'
						: undefined}
				class={fieldClass}
				aria-label={row.label}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? errorId : undefined}
				disabled={saving}
			/>
		{/if}
		<Button variant="primary" size="sm" onclick={save} loading={saving}>
			<Check size={16} strokeWidth={2.5} />
			<span class="sr-only">Save {row.label}</span>
		</Button>
	</div>
	<div class="flex items-center justify-between gap-sm">
		{#if error}
			<p id={errorId} role="alert" class="text-label text-late-red">{error}</p>
		{:else if device.isMouse}
			<p class="text-caption text-ink-pencil">
				{multiline ? 'Ctrl+Enter saves' : 'Enter saves'} · Esc cancels
			</p>
		{/if}
		<div class="ml-auto">
			<Button variant="text" size="sm" onclick={oncancel} disabled={saving}>Cancel</Button>
		</div>
	</div>
</div>
