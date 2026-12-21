<script lang="ts">
	/**
	 * The compare of a Likely duplicate group (spec #45): one column per item, all its photos on
	 * top, then the rows of `cleanup/compareRows.ts` with differing values highlighted. On the
	 * desk the columns sit side by side (a third of the width each, scrolling past three); on the
	 * phone there are two: the kept one (the first until one is kept) stays on the left and the
	 * right one swipes through the rest. Each column has Keep this one and Not this one; after Keep
	 * this one a highlighted value in another column can be marked "take". The Keep summary shows
	 * before anything is written. State is `workflows/compare.svelte.ts`.
	 */
	import { untrack } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { compareRows } from '$lib/cleanup/compareRows';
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

	const rows = $derived(compareRows(compare.columns));
	const texts = $derived(
		Object.fromEntries(rows.map((r) => [r.key, compare.columns.map((c) => r.text(c))] as const))
	);

	// Desk: every column, a third of the width each. Phone: the kept one (else the first) fixed on
	// the left, the right one stepping through the others (swipe, or the arrows).
	let rightAt = $state(0);
	const left = $derived(
		compare.columns.find((c) => c.id === compare.keptId) ?? compare.columns[0] ?? null
	);
	const others = $derived(compare.columns.filter((c) => c.id !== left?.id));
	const right = $derived(others[Math.min(rightAt, others.length - 1)] ?? null);
	const shown = $derived(
		device.isWide ? compare.columns : [left, right].filter((c): c is NonNullable<typeof c> => !!c)
	);
	$effect(() => {
		void compare.keptId;
		untrack(() => (rightAt = 0));
	});
	const step = (by: number): void => {
		rightAt = Math.max(0, Math.min(others.length - 1, Math.min(rightAt, others.length - 1) + by));
	};
	let swipeFrom: number | null = null;
	const perView = $derived(device.isWide ? 3 : 2);
	// Each column is its share of the strip minus the gaps (gap-md = 12px); the rest scrolls.
	const columnWidth = $derived(`calc((100% - ${(perView - 1) * 12}px) / ${perView})`);
	const keptIndex = $derived(compare.columns.findIndex((c) => c.id === compare.keptId));

	function differs(key: string): boolean {
		const values = texts[key] ?? [];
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
		{#if !device.isWide && others.length > 1}
			<div class="flex items-center justify-end gap-sm text-label text-ink-faded">
				<button
					type="button"
					class="btn-icon-touch"
					aria-label="Previous item"
					disabled={rightAt <= 0}
					onclick={() => step(-1)}>‹</button
				>
				<span>{Math.min(rightAt, others.length - 1) + 2} of {compare.columns.length}</span>
				<button
					type="button"
					class="btn-icon-touch"
					aria-label="Next item"
					disabled={rightAt >= others.length - 1}
					onclick={() => step(1)}>›</button
				>
			</div>
		{/if}
		<div
			class="grid gap-x-md gap-y-sm {device.isWide ? 'snap-x snap-mandatory overflow-x-auto' : ''}"
			style:grid-template-columns="repeat({shown.length}, {columnWidth})"
			role="table"
			aria-label="Compare the duplicates"
			ontouchstart={(e) => (swipeFrom = e.touches[0]?.clientX ?? null)}
			ontouchend={(e) => {
				const to = e.changedTouches[0]?.clientX;
				if (
					!device.isWide &&
					swipeFrom !== null &&
					to !== undefined &&
					Math.abs(to - swipeFrom) > 48
				)
					step(to < swipeFrom ? 1 : -1);
				swipeFrom = null;
			}}
		>
			{#each shown as column (column.id)}
				<div class="flex snap-start flex-col gap-sm" role="columnheader">
					<ul class="flex flex-wrap gap-xs" aria-label="Photos of {column.name}">
						{#each column.attachments.filter((a) => a.type === 'photo') as photo (photo.id)}
							<li>
								<ItemPhoto src={thumbnailUrl(column.id, photo.id)} alt={column.name} size="strip" />
							</li>
						{:else}
							<li>
								<ItemPhoto src={null} alt={column.name} size="strip" />
							</li>
						{/each}
					</ul>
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
				{#each shown as column (column.id)}
					{@const value = row.text(column)}
					{@const taken = compare.takes[row.key] === column.id}
					{@const takeable =
						row.take &&
						!!compare.keptId &&
						column.id !== compare.keptId &&
						!!value &&
						value !== (texts[row.key]?.[keptIndex] ?? '')}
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
