<script lang="ts">
	/**
	 * The Needs a look · n block (spec #45): an item's open problems, each with its fix and its
	 * Dismissal in place, the one you came for (`highlight`) ringed. One component for the item
	 * page's strip, Search's detail pane (both are `ItemView`) and Cleanup's fix pane. Hidden when
	 * there is nothing; a quiet "n dismissed" opens the Restore list. It reads the item's problems
	 * again whenever the open item changes (a fix, a rename, a Move) or another screen wrote it.
	 * Fixes are `fixes/index.ts`; kinds' words are `lib/cleanup/kinds.ts`.
	 */
	import { untrack } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import type { ItemProblem } from '$lib/api/items';
	import { kindOfProblem } from '$lib/cleanup/kinds';
	import { showToast } from '$lib/stores/ui.svelte';
	import type { ItemDetail } from '$lib/types';
	import { errorMessage } from '$lib/utils/errorMessage';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { NeedsALook } from '$lib/workflows/needsALook.svelte';
	import CompareView from './compare/CompareView.svelte';
	import { FIXES } from './fixes';
	import PhotoFixResult from './PhotoFixResult.svelte';

	interface Props {
		item: ItemDetail;
		/** The problem the visitor came for (Cleanup's open row). */
		highlight?: ItemProblem;
		/**
		 * Dismisses the highlighted problem for the host (Cleanup also moves on to the next row);
		 * the others dismiss here.
		 */
		ondismiss?: () => void;
		/** A dismissal or restore happened: the host's own lists read again. */
		onchange?: () => void;
		/** A duplicate keep deleted this item (another one was kept): the host leaves the item. */
		onitemdeleted?: () => void;
		/** The problems that are dismissed for this item, whenever they change. */
		ondismissedchange?: (dismissed: ItemProblem[]) => void;
	}

	let { item, highlight, ondismiss, onchange, onitemdeleted, ondismissedchange }: Props = $props();

	const look = new NeedsALook(undefined, () => onchange?.());
	let showDismissed = $state(false);
	// A Photo fix started from here keeps its result on show, even after its problem is gone.
	const photoFix = $derived(itemDetailWorkflow.fillInBlock);
	let comparing = $state(false);

	/** The group the item is in, this item first (the strip's Likely duplicate row). */
	const others = $derived(look.duplicateGroup.filter((id) => id !== item.id));
	const hasGroup = $derived(others.length > 0);
	const count = $derived(look.open.length + (hasGroup ? 1 : 0));

	async function notADuplicate(): Promise<void> {
		try {
			await look.notADuplicate(item.name);
		} catch (err) {
			showToast(`Could not dismiss: ${errorMessage(err, 'try again')}`, 'error');
		}
	}

	$effect(() => {
		const dismissed = [...look.dismissed];
		untrack(() => ondismissedchange?.(dismissed));
	});

	// A new copy of the item (every write reloads it) means the problems may have changed.
	$effect(() => {
		const id = item.id;
		void item;
		untrack(() => void look.load(id));
	});

	async function dismiss(problem: ItemProblem): Promise<void> {
		if (problem === highlight && ondismiss) return ondismiss();
		try {
			await look.dismiss(problem, item.name);
		} catch (err) {
			showToast(`Could not dismiss: ${errorMessage(err, 'try again')}`, 'error');
		}
	}

	async function restore(problem: ItemProblem): Promise<void> {
		try {
			await look.restore(problem);
		} catch (err) {
			showToast(`Could not restore: ${errorMessage(err, 'try again')}`, 'error');
		}
	}
</script>

{#if count > 0 || look.dismissed.length > 0 || photoFix}
	<section class="flex flex-col gap-sm" aria-label="Needs a look">
		{#if count > 0}
			<h2 class="font-interface text-label font-bold text-ink-faded">
				Needs a look · {count}
			</h2>
			{#each look.open as problem (problem)}
				{@const spec = FIXES[problem]}
				{@const Fix = spec.fix}
				<div
					class="rounded-card {problem === highlight ? 'ring-2 ring-brass-ink' : ''}"
					data-problem={problem}
				>
					<NeedsLookNote>
						{spec.text(look)}
						{#snippet actions()}
							{#if Fix}<Fix {look} />{/if}
							<Button variant="text" size="sm" onclick={() => void dismiss(problem)}
								>{kindOfProblem(problem).dismissLabel}</Button
							>
						{/snippet}
					</NeedsLookNote>
				</div>
			{/each}
		{/if}
		{#if photoFix}<PhotoFixResult {item} />{/if}
		{#if hasGroup}
			<div class="rounded-card" data-problem="duplicate">
				<NeedsLookNote>
					Likely a duplicate of {others.length} other {others.length === 1 ? 'item' : 'items'}.
					{#snippet actions()}
						<Button variant="line" size="sm" onclick={() => (comparing = true)}>Compare</Button>
						<Button variant="text" size="sm" onclick={() => void notADuplicate()}
							>Not a duplicate</Button
						>
					{/snippet}
				</NeedsLookNote>
			</div>
		{/if}
		{#if look.dismissed.length > 0}
			<button
				type="button"
				class="self-start text-label text-ink-faded underline"
				aria-expanded={showDismissed}
				onclick={() => (showDismissed = !showDismissed)}
			>
				{look.dismissed.length} dismissed
			</button>
			{#if showDismissed}
				<ul class="flex flex-col gap-xs">
					{#each look.dismissed as problem (problem)}
						<li class="flex items-center justify-between gap-md text-label text-ink-faded">
							<span>{kindOfProblem(problem).label}</span>
							<Button variant="text" size="sm" onclick={() => void restore(problem)}>Restore</Button
							>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</section>
{/if}

{#if comparing && hasGroup}
	<Sheet open title="Compare" onclose={() => (comparing = false)}>
		<CompareView
			ids={[item.id, ...others]}
			{onchange}
			onkept={(keptId) => {
				comparing = false;
				if (keptId === item.id) onchange?.();
				else onitemdeleted?.();
			}}
		/>
	</Sheet>
{/if}
