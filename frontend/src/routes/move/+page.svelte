<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import CameraStrip from '$lib/components/camera/CameraStrip.svelte';
	import DestinationDivider from '$lib/components/move/DestinationDivider.svelte';
	import DestinationPickerSheet from '$lib/components/move/DestinationPickerSheet.svelte';
	import MoveLogRow from '$lib/components/move/MoveLogRow.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { entities } from '$lib/api/entities';
	import { printer } from '$lib/api/printer';
	import { destinationText } from '$lib/move/destinationText';
	import { resolveNavHref } from '$lib/navigation/config';
	import { classifyMoveCode } from '$lib/scan/moveCode';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { fileUnder } from '$lib/services/destinationWriter';
	import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { undoStore } from '$lib/services/undoStore.svelte';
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
				nextTag: async () => {
					try {
						return (await printer.get()).next_tag_number;
					} catch {
						return null;
					}
				},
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
	/** The camera strip is off every time the task opens: never persisted. */
	let stripOpen = $state(false);
	let unregister: (() => void) | null = null;
	let destroyed = false;

	afterNavigate(({ from }) => {
		if (from) task.openedFrom(from.url.pathname + from.url.search);
	});

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.move()) return;
		await task.start();
		// Never register after the page closed: a task left registered swallows every later scan.
		if (destroyed) return;
		unregister = scanRouter.registerTask({
			label: 'Moving',
			handles: ['asset', 'location', 'entity'],
			onCode: (code) => task.handleCode(code),
			// The header's Scan button opens the strip, not the full-screen camera.
			openCamera: () => (stripOpen = true),
			done: () => {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				void goto(resolveNavHref(task.doneTarget));
			},
		});
	});

	onDestroy(() => {
		destroyed = true;
		unregister?.();
	});

	async function pick(locationId: string): Promise<boolean> {
		return task.setLocation(locationId);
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

		{#if task.visitRows.length > 0}
			<div>
				<SectionTab label="{task.doneCount} done this session" flush />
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
		{:else if task.earlierRows.length === 0}
			<p class="font-interface text-body text-ink-faded">
				{task.destination ? 'Scan an item to file it here.' : 'Scan a location first.'}
			</p>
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
	onpick={pick}
	onset={set}
/>
