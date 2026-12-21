<script lang="ts">
	/**
	 * The compare of a Likely duplicate group (spec #45): one column per item, photos on top, then
	 * the fields with differing values highlighted. On the desk the columns sit side by side (a
	 * third of the width each, scrolling past three); on the phone two at a time with the strip
	 * snapping as you swipe. Each column has Keep this one and Not this one; after Keep this one a
	 * highlighted value in another column can be marked "take". The Keep summary shows before
	 * anything is written. State is `workflows/compare.svelte.ts`.
	 */
	import { untrack } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { fieldOrder, planFields } from '$lib/cleanup/keepPlan';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import { Compare } from '$lib/workflows/compare.svelte';
	import KeepSummary from './KeepSummary.svelte';

	interface Props {
		/** The group's item ids, in the order of the columns. */
		ids: string[];
		/** A pair dismissal happened (or was undone): the host's lists read again. */
		onchange?: () => void;
		/**
		 * Dismisses the whole group for the host (Cleanup also opens the next group); without it
		 * Not duplicates dismisses the pairs here.
		 */
		onnotduplicates?: () => void;
		/** The keep went through (the kept item's id): the others are deleted, so the host opens the
		 * next group or goes back. */
		onkept?: (keptId: string) => void;
	}

	let { ids, onchange, onnotduplicates, onkept }: Props = $props();

	const compare = new Compare(undefined, () => onchange?.());

	// Keyed on the ids' content: the host's list re-reading gives a new array of the same ids.
	const idKey = $derived(ids.join('\n'));
	$effect(() => {
		const list = idKey.split('\n');
		untrack(() => void compare.load(list));
	});

	const rows = $derived(fieldOrder(compare.columns));
	const fields = $derived(compare.columns.map(planFields));
	const keptFields = $derived(
		fields[compare.columns.findIndex((c) => c.id === compare.keptId)] ?? null
	);
	const perView = $derived(device.isWide ? 3 : 2);
	// Each column is its share of the strip minus the gaps (gap-md = 12px); the rest scrolls.
	const columnWidth = $derived(`calc((100% - ${(perView - 1) * 12}px) / ${perView})`);

	function differs(key: string): boolean {
		const values = fields.map((f) => f[key]?.value.text ?? '');
		return values.some((v) => v !== values[0]);
	}

	async function guard(action: () => Promise<void>): Promise<void> {
		try {
			await action();
		} catch (err) {
			showToast(`Could not dismiss: ${errorMessage(err, 'try again')}`, 'error');
		}
	}

	async function keep(): Promise<void> {
		const keptId = compare.keptId;
		try {
			if ((await compare.runKeep()) && keptId) onkept?.(keptId);
		} catch (err) {
			showToast(`Could not keep: ${errorMessage(err, 'try again')}`, 'error');
		}
	}

	function notDuplicates(): void {
		if (onnotduplicates) onnotduplicates();
		else void guard(() => compare.notDuplicates());
	}
</script>

{#if compare.status === 'error'}
	<p class="text-label text-ink-faded">Could not load these items to compare.</p>
{:else if compare.status !== 'ready'}
	<p class="text-label text-ink-faded">Loading the items&hellip;</p>
{:else if compare.columns.length < 2}
	<p class="text-label text-ink-faded">Nothing left to compare.</p>
{:else}
	<div class="flex flex-col gap-md" data-testid="compare">
		<div
			class="grid snap-x snap-mandatory gap-x-md gap-y-sm overflow-x-auto"
			style:grid-template-columns="repeat({compare.columns.length}, {columnWidth})"
			role="table"
			aria-label="Compare the duplicates"
		>
			{#each compare.columns as column (column.id)}
				<div class="flex snap-start flex-col gap-sm" role="columnheader">
					<ItemPhoto
						src={thumbnailUrl(column.id, column.thumbnailId)}
						alt={column.name}
						size="card"
					/>
					<Button
						variant={compare.keptId === column.id ? 'primary' : 'line'}
						size="sm"
						onclick={() => compare.keep(column.id)}>Keep this one</Button
					>
					<Button
						variant="text"
						size="sm"
						onclick={() => void guard(() => compare.notThisOne(column.id))}>Not this one</Button
					>
				</div>
			{/each}
			{#each rows as row (row.key)}
				{@const hot = differs(row.key)}
				{#each compare.columns as column, i (column.id)}
					{@const value = fields[i][row.key]?.value.text ?? ''}
					{@const taken = compare.takes[row.key] === column.id}
					{@const takeable =
						!!compare.keptId &&
						column.id !== compare.keptId &&
						!!value &&
						value !== (keptFields?.[row.key]?.value.text ?? '')}
					<div
						class="snap-start rounded-card px-sm py-xs {hot ? 'bg-brass-wash' : ''} {taken
							? 'outline outline-2 outline-brass-ink'
							: ''}"
						role="cell"
						data-field={row.key}
						data-differs={hot}
					>
						<span class="block text-label text-ink-faded">{row.label}</span>
						{#if takeable}
							<button
								type="button"
								class="block w-full text-left font-record text-body text-ink underline decoration-dotted"
								aria-pressed={taken}
								aria-label="Take {row.label} from {column.name}"
								onclick={() => compare.toggleTake(row.key, column.id)}>{value}</button
							>
						{:else}
							<span class="block break-words font-record text-body text-ink">{value || '—'}</span>
						{/if}
					</div>
				{/each}
			{/each}
			{#each compare.columns as column (column.id)}
				<div class="snap-start px-sm py-xs" role="cell">
					<span class="block text-label text-ink-faded">Tags</span>
					<span class="block font-record text-body text-ink"
						>{column.tags.map((t) => t.name).join(', ') || '—'}</span
					>
				</div>
			{/each}
			{#each compare.columns as column (column.id)}
				<div class="snap-start px-sm py-xs" role="cell">
					<span class="block text-label text-ink-faded">Attachments</span>
					<span class="block font-record text-body text-ink">{column.attachments.length}</span>
				</div>
			{/each}
		</div>

		{#if compare.plan}
			<KeepSummary
				plan={compare.plan}
				names={compare.names}
				onchooseasset={(id) => compare.chooseAsset(id)}
				onconfirm={() => void keep()}
				oncancel={() => (compare.keptId = null)}
				busy={compare.busy}
				failure={compare.failure}
			/>
		{/if}
		<div>
			<Button variant="line" size="sm" onclick={notDuplicates}>Not duplicates</Button>
		</div>
	</div>
{/if}
