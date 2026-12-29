<script lang="ts">
	import { RotateCcw, Search } from 'lucide-svelte';
	import { onDestroy, onMount } from 'svelte';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { barcode } from '$lib/api/barcode';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import Button from '$lib/components/Button.svelte';
	import CameraStrip from '$lib/components/camera/CameraStrip.svelte';
	import AddByNameSheet from '$lib/components/move/AddByNameSheet.svelte';
	import BarcodeChoiceSheet from '$lib/components/move/BarcodeChoiceSheet.svelte';
	import DestinationDivider from '$lib/components/move/DestinationDivider.svelte';
	import DestinationPickerSheet from '$lib/components/move/DestinationPickerSheet.svelte';
	import MoveLogRow from '$lib/components/move/MoveLogRow.svelte';
	import RecentLocations from '$lib/components/move/RecentLocations.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import WaitingRow from '$lib/components/move/WaitingRow.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { entities } from '$lib/api/entities';
	import { destinationText } from '$lib/move/destinationText';
	import { resolveNavHref } from '$lib/navigation/config';
	import { scanFeedback } from '$lib/scan/feedback.svelte';
	import { classifyMoveCode } from '$lib/scan/moveCode';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { fileUnder } from '$lib/services/destinationWriter';
	import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { undoStore } from '$lib/services/undoStore.svelte';
	import { readNextTag } from '$lib/scan/lookup';
	import { showToast } from '$lib/stores/ui.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { MoveTask } from '$lib/workflows/moveTask.svelte';
	import { moveVisit } from '$lib/workflows/moveVisit.svelte';

	/**
	 * The Move task (spec #44, replaces /relocate): scans go to the task while this page is open.
	 * A location sets the Destination, an item is filed under it. Thin view over `MoveTask`, which
	 * `moveVisit` keeps across a detour (`MoveVisitGuard` ends it).
	 */
	const kept = moveVisit.task;
	const task = kept ?? newTask();
	moveVisit.hold(task);

	function newTask(): MoveTask {
		return new MoveTask({
			store: undoStore,
			classify: (code) =>
				classifyMoveCode(code, {
					get: entities.get,
					holdersOf: entities.holdersOf,
					nextTag: readNextTag,
					barcodeItems: barcode.items,
				}),
			fileUnder,
			describeLocation: async (id) => {
				const found = await entities.get(id);
				if (!found.isLocation) throw new Error('Not a location');
				return { name: found.name, path: found.path.map((p) => p.name) };
			},
			toast: (message, type) => showToast(message, type),
			signal: (outcome) => scanFeedback.signal(outcome),
			refresh: refreshAfterItemWrite,
		});
	}

	let pickerOpen = $state(false);
	let addByNameOpen = $state(false);
	/** The camera strip is off every time the task opens: never persisted. */
	let stripOpen = $state(false);
	let unregister: (() => void) | null = null;
	let destroyed = false;

	afterNavigate(({ from }) => {
		// After a reload `from` has no address (its type says otherwise). Coming back from a
		// detour keeps where the visit was first opened from.
		if (!kept && from?.url) task.openedFrom(from.url.pathname + from.url.search);
	});

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.move()) return;
		if (!kept) await task.start();
		// Move here (a location page) opens this with that location as the Destination.
		const to = page.url.searchParams.get('to');
		if (to) {
			await task.setLocation(to);
			// Applied once: a reload must not override a Destination picked since.
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			replaceState(resolveNavHref('/move'), {});
		}
		// Never register after the page closed: a task left registered swallows every later scan.
		if (destroyed) return;
		unregister = scanRouter.registerTask({
			label: 'Moving',
			handles: ['asset', 'location', 'entity', 'barcode'],
			onCode: (code) => task.handleCode(code),
			// The header's Scan button opens the strip, not the full-screen camera.
			openCamera: () => (stripOpen = true),
			done: () => {
				moveVisit.done();
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				void goto(resolveNavHref(task.doneTarget));
			},
		});
	});

	onDestroy(() => {
		destroyed = true;
		unregister?.();
	});

	async function set(destination: Parameters<MoveTask['setDestination']>[0]): Promise<boolean> {
		await task.setDestination(destination);
		showToast(`Destination: ${destinationText(destination).title}`, 'success');
		return true;
	}
</script>

<AppContainer>
	<div class="flex flex-col gap-lg pb-section pt-sm">
		<h1 class="sr-only">Move things</h1>

		<DestinationDivider
			path={task.destinationPath}
			detail={task.destinationText?.detail}
			onclick={() => (pickerOpen = true)}
		/>

		{#if stripOpen}
			<CameraStrip queued={task.queuedCount} onclose={() => (stripOpen = false)} />
		{/if}

		<Button variant="secondary" full onclick={() => (addByNameOpen = true)}>
			<Search size={16} aria-hidden="true" /> Add by name
		</Button>

		{#if task.resumed}
			{@const { name, minutesAgo } = task.resumed}
			<div
				class="flex flex-col gap-sm rounded-card border border-brass-fill bg-brass-wash px-md py-md"
				role="status"
			>
				<p class="font-interface text-body text-ink">
					Still moving to {name} ({minutesAgo < 1 ? 'set just now' : `set ${minutesAgo} min ago`})
				</p>
				<div class="flex gap-sm">
					<Button variant="secondary" full onclick={() => void task.keepDestination()}>Keep</Button>
					<Button variant="secondary" full onclick={() => void task.clearDestination()}>
						Clear
					</Button>
				</div>
			</div>
		{/if}

		{#if task.notFiled.count > 0}
			{@const { count, offline } = task.notFiled}
			<div class="flex flex-col gap-sm">
				<p class="font-interface text-body text-late-red" role="status">
					{#if offline}
						No connection · {count} {count === 1 ? 'scan' : 'scans'} not filed
					{:else}
						{count} not filed
					{/if}
				</p>
				<Button variant="secondary" full onclick={() => void task.retryAll()}>
					<RotateCcw size={16} aria-hidden="true" /> Retry all failed
				</Button>
			</div>
		{/if}

		{#if !task.destination}
			<div class="flex flex-col gap-sm">
				<p class="font-interface text-body text-ink-faded">
					{task.recentLocations.length > 0
						? 'Scan a location code, tap a recent one, or pick Lend or Gone.'
						: 'Scan a location code, or pick a location, Lend or Gone.'}
				</p>
				<RecentLocations
					locations={task.recentLocations}
					onpick={(id) => void task.setLocation(id)}
				/>
			</div>
		{/if}

		{#if task.waitingCount > 0}
			<div>
				<SectionTab label="Waiting for a destination" flush />
				<ul class="flex flex-col" aria-label="Waiting for a destination">
					{#each task.waitingRows as row (row.key)}
						<WaitingRow {row} onremove={() => task.removeWaiting(row.key)} />
					{/each}
				</ul>
			</div>
		{/if}

		{#if task.visitRows.length > 0}
			<div>
				<SectionTab label="{task.doneCount} done this session" flush>
					{#snippet actions()}
						<button
							type="button"
							disabled={!task.canUndoLast}
							onclick={() => void task.undoLast()}
							class="relative flex items-center gap-xs rounded-control px-sm py-xs font-interface text-label font-bold text-brass-ink disabled:opacity-45 {FOCUS_RING} {TOUCH_HIT_AREA}"
						>
							<RotateCcw size={12} aria-hidden="true" /> Undo last
						</button>
					{/snippet}
				</SectionTab>
				<ul class="flex flex-col" aria-label="Filed this visit">
					{#each task.visitRows as row (row.key)}
						<MoveLogRow
							{row}
							fresh
							onundo={() => void task.undo(row.key)}
							onretry={() => void task.retry(row.key)}
						/>
					{/each}
				</ul>
			</div>
		{:else if task.destination && task.earlierRows.length === 0}
			<p class="font-interface text-body text-ink-faded">Scan an item to file it here.</p>
		{/if}

		{#if task.earlierRows.length > 0}
			<div>
				<SectionTab label="earlier" flush />
				<ul class="flex flex-col" aria-label="Filed earlier">
					{#each task.earlierRows as row (row.key)}
						<MoveLogRow
							{row}
							onundo={() => void task.undo(row.key)}
							onretry={() => void task.retry(row.key)}
						/>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</AppContainer>

<DestinationPickerSheet
	bind:open={pickerOpen}
	currentId={task.location?.id ?? null}
	destination={task.destination}
	onpick={(id) => task.setLocation(id)}
	onset={set}
/>

<AddByNameSheet bind:open={addByNameOpen} onpick={(item) => task.fileItem(item)} />

<BarcodeChoiceSheet
	items={task.choices}
	held={task.heldCount}
	onpick={(item) => task.pick(item)}
	onclose={() => task.closeChoices()}
/>

<ConfirmDialog
	open={task.undoQuestion !== null}
	title="Changed since, undo anyway?"
	message="{task.undoQuestion?.name ?? ''} was changed after this move. Undo puts it back anyway."
	confirmLabel="Undo anyway"
	cancelLabel="Keep as it is"
	onConfirm={() => void task.undoAnyway()}
	onCancel={() => task.cancelUndo()}
/>
