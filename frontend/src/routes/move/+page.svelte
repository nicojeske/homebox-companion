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
	import MoveFinish from '$lib/components/move/MoveFinish.svelte';
	import MoveLogRow from '$lib/components/move/MoveLogRow.svelte';
	import RecentLocations from '$lib/components/move/RecentLocations.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import WaitingRow from '$lib/components/move/WaitingRow.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { entities } from '$lib/api/entities';
	import { locations } from '$lib/api/locations';
	import { visitLabel } from '$lib/move/history';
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
			loadPlaces: async () =>
				(await locations.overview()).locations.map(({ id, name, path }) => ({
					id,
					name,
					path: path.slice(0, -1).map((p) => p.name),
				})),
			toast: (message, type) => showToast(message, type),
			signal: (outcome) => scanFeedback.signal(outcome),
			checkPlace: (id) => entities.get(id),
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
		// Back from a detour: the Destination may have been deleted there.
		else void task.checkDestination();
		// Move here (a location page) opens this with that location as the Destination.
		const to = page.url.searchParams.get('to');
		if (to) {
			task.backToList();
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
			// A slow lookup must not hold back the next code's row; the task keeps the order.
			overlaps: true,
			// The header's Scan button opens the strip, not the full-screen camera.
			openCamera: () => (stripOpen = true),
			done: () => {
				// Done shows the finish screen first, when there is something to show.
				if (!task.finishing && (task.visitRows.length > 0 || task.waitingCount > 0)) {
					stripOpen = false;
					task.showFinish();
					window.scrollTo({ top: 0 });
				} else leaveMove();
			},
		});
	});

	onDestroy(() => {
		destroyed = true;
		unregister?.();
	});

	function leaveMove(): void {
		moveVisit.done();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(task.doneTarget));
	}

	/** The row kept in view; the log below lists the rest. */
	const last = $derived(task.lastRow);
	const older = $derived(task.visitRows.filter((r) => r.key !== last?.key));
	const addTitle = $derived.by(() => {
		const kind = task.destination?.kind;
		if (!kind) return 'Add by name';
		return kind === 'location' ? `Add to ${task.destinationPath}` : task.destinationPath;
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

		{#if task.finishing}
			<MoveFinish {task} onleave={leaveMove} />
		{:else}
			<!-- Stays in view while the log scrolls (#213 M5): where scans go and what the last did -->
			<div
				class="below-task-strip sticky z-20 -mx-gutter flex flex-col gap-sm bg-oak px-gutter py-sm"
				data-testid="move-pinned"
			>
				<DestinationDivider
					path={task.destinationPath}
					detail={task.destinationText?.detail}
					kind={task.destination?.kind}
					onclick={() => (pickerOpen = true)}
				/>

				{#if stripOpen}
					<CameraStrip queued={task.queuedCount} onclose={() => (stripOpen = false)} />
				{/if}

				{#if last}
					<ul class="flex flex-col" aria-label="Last scanned">
						{#key last.key}
							<MoveLogRow
								row={last}
								fresh
								onundo={() => void task.undo(last.key)}
								onretry={() => void task.retry(last.key)}
							/>
						{/key}
					</ul>
				{/if}
			</div>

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
						<Button variant="secondary" full onclick={() => void task.keepDestination()}
							>Keep</Button
						>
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

			{#if !task.destination && task.recentLocations.length > 0}
				<div class="flex flex-col gap-sm">
					<p class="font-interface text-label text-ink-faded">Recent</p>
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
					{#if older.length > 0}
						<ul class="flex flex-col" aria-label="Filed this visit">
							{#each older as row (row.key)}
								<MoveLogRow
									{row}
									onundo={() => void task.undo(row.key)}
									onretry={() => void task.retry(row.key)}
								/>
							{/each}
						</ul>
					{/if}
				</div>
			{:else if task.destination && task.earlierRows.length === 0}
				<p class="font-interface text-body text-ink-faded">Scan an item to file it here.</p>
			{/if}

			{#if task.earlierRows.length > 0}
				<div>
					<SectionTab label="earlier" flush />
					{#each task.earlierVisits as visit (visit.rows[0].key)}
						{@const when = visitLabel(visit.at, Date.now())}
						<h3 class="mt-sm pb-xs font-interface text-label text-ink-faded">{when}</h3>
						<ul class="flex flex-col" aria-label="Filed {when}">
							{#each visit.rows as row (row.key)}
								<MoveLogRow
									{row}
									onundo={() => void task.undo(row.key)}
									onretry={() => void task.retry(row.key)}
								/>
							{/each}
						</ul>
					{/each}
				</div>
			{/if}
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

<AddByNameSheet
	bind:open={addByNameOpen}
	title={addTitle}
	scanned={task.scanned}
	onpick={(item) => task.fileItem(item)}
/>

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

<ConfirmDialog
	open={task.retryQuestion !== null}
	title="Retry an earlier scan?"
	message={task.retryQuestion?.message ?? ''}
	confirmLabel="Retry"
	cancelLabel="Not now"
	onConfirm={() => void task.retryAnyway()}
	onCancel={() => task.cancelRetry()}
/>
