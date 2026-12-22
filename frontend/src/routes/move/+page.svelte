<script lang="ts">
	import { RotateCcw, Search } from 'lucide-svelte';
	import { onDestroy, onMount } from 'svelte';
	import { afterNavigate, beforeNavigate, goto, replaceState } from '$app/navigation';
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

	/**
	 * The Move task (spec #44, replaces /relocate): scans go to the task while this page is open.
	 * A location sets the Destination, an item is filed under it. Thin view over `MoveTask`.
	 */
	const task = new MoveTask({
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
		refresh: refreshAfterItemWrite,
	});

	let pickerOpen = $state(false);
	let addByNameOpen = $state(false);
	/** The camera strip is off every time the task opens: never persisted. */
	let stripOpen = $state(false);
	let unregister: (() => void) | null = null;
	let destroyed = false;

	afterNavigate(({ from }) => {
		// After a reload `from` has no address (its type says otherwise).
		if (from?.url) task.openedFrom(from.url.pathname + from.url.search);
	});

	/**
	 * Leaving with items waiting asks first (Done, a tab, Back, any link). Leave writes nothing.
	 * A reload or closing the tab just drops them: waiting items are never stored.
	 */
	let leaveTo = $state<string | null>(null);
	let leaving = false;
	/** Done was tapped: leaving then forgets the Destination and says what was moved. */
	let finishing = false;
	beforeNavigate((navigation) => {
		if (leaving || navigation.willUnload || task.waitingCount === 0 || !navigation.to) return;
		navigation.cancel();
		leaveTo = navigation.to.url.pathname + navigation.to.url.search + navigation.to.url.hash;
	});

	function leave() {
		const target = leaveTo;
		leaveTo = null;
		leaving = true;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		if (target) void goto(resolveNavHref(target));
	}

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.move()) return;
		await task.start();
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
				finishing = true;
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				void goto(resolveNavHref(task.doneTarget));
			},
		});
	});

	onDestroy(() => {
		destroyed = true;
		unregister?.();
		void (finishing ? task.finish() : task.leave());
	});

	/** Stay: the question about waiting items also calls off a Done. */
	function stay() {
		leaveTo = null;
		finishing = false;
	}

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
	onpick={(item) => task.fileItem(item)}
	onclose={() => task.closeChoices()}
/>

<ConfirmDialog
	open={leaveTo !== null}
	title="Items still waiting"
	message="{task.waitingCount} {task.waitingCount === 1
		? 'item is'
		: 'items are'} still waiting for a destination. Leave without moving them?"
	confirmLabel="Leave"
	cancelLabel="Stay"
	onConfirm={leave}
	onCancel={stay}
/>
