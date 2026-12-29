<script lang="ts">
	/**
	 * The finish screen of a Move (#213 M24), shown after Done: what went where, what was not
	 * moved (with Retry), what still waits for a Destination, Undo all, Next box (a new visit)
	 * and the way out. Leaving from here asks nothing: it is all on screen.
	 */
	import { RotateCcw } from 'lucide-svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import MoveLogRow from '$lib/components/move/MoveLogRow.svelte';
	import WaitingRow from '$lib/components/move/WaitingRow.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import type { MoveTask } from '$lib/workflows/moveTask.svelte';

	let { task, onleave }: { task: MoveTask; onleave: () => void } = $props();

	let confirmingUndo = $state(false);
	const failed = $derived(task.visitRows.filter((r) => r.canRetry));
	const left = $derived(failed.length > 0 || task.waitingCount > 0);
</script>

<div class="flex flex-col gap-lg" data-testid="move-finish">
	<p class="font-interface text-body font-bold text-ink" role="status">
		{task.finishLine ?? 'Nothing was moved'}
	</p>

	{#each task.finishGroups as group (group.key)}
		<div>
			<SectionTab label={group.title} count={group.rows.length} flush />
			<ul class="flex flex-col" aria-label={group.title}>
				{#each group.rows as row (row.key)}
					<MoveLogRow {row} onundo={() => void task.undo(row.key)} onretry={() => {}} />
				{/each}
			</ul>
		</div>
	{/each}

	{#if failed.length > 0}
		<div>
			<SectionTab label="Not moved" count={failed.length} flush />
			<ul class="flex flex-col" aria-label="Not moved">
				{#each failed as row (row.key)}
					<MoveLogRow {row} onundo={() => {}} onretry={() => void task.retry(row.key)} />
				{/each}
			</ul>
		</div>
	{/if}

	{#if task.waitingCount > 0}
		<div>
			<SectionTab label="Still waiting for a destination" count={task.waitingCount} flush />
			<ul class="flex flex-col" aria-label="Still waiting for a destination">
				{#each task.waitingRows as row (row.key)}
					<WaitingRow {row} onremove={() => task.removeWaiting(row.key)} />
				{/each}
			</ul>
		</div>
	{/if}

	<div class="flex flex-col gap-sm">
		{#if task.canUndoLast}
			<Button variant="secondary" full onclick={() => (confirmingUndo = true)}>
				<RotateCcw size={16} aria-hidden="true" /> Undo all
			</Button>
		{/if}
		{#if left}
			<Button variant="text" full onclick={() => task.backToList()}>Back to the list</Button>
		{/if}
	</div>
</div>

<BottomBar class="flex gap-md">
	<Button variant="secondary" full onclick={onleave}>Leave Move</Button>
	<Button full disabled={task.busy} onclick={() => void task.nextBox()}>Next box</Button>
</BottomBar>

<ConfirmDialog
	open={confirmingUndo}
	title="Undo all?"
	message="Everything this visit moved goes back to where it was."
	confirmLabel="Undo all"
	cancelLabel="Keep"
	onConfirm={() => {
		confirmingUndo = false;
		void task.undoAll();
	}}
	onCancel={() => (confirmingUndo = false)}
/>
