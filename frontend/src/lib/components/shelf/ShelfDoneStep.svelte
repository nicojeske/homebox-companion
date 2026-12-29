<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { CircleCheck, House, Layers, MapPin, Move, Plus, Printer } from 'lucide-svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import Button from '$lib/components/Button.svelte';
	import CeilingWarning from '$lib/components/CeilingWarning.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
	import { scanAnotherShelf, scanMoreHere } from '$lib/shelf/navigate';
	import { doneWords, locationName } from '$lib/shelf/done';
	import { bulkPrintTags } from '$lib/workflows/bulkPrintTags.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { ShelfDone } from '$lib/workflows/shelfDone.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';

	/**
	 * Done (spec #46, #171, #192): a check mark, "Added n items to path · k tagged", "Updated m you
	 * already had" when any, the items as drawer rows (photo, name, tag number; each opens its item
	 * page), "n not tagged" with Print tags for the added ones without a tag (one run at a time), then
	 * More in this location (Capture, empty grid), Open the location, Move all to… (a shelf filed to
	 * the wrong place) and Home. The next step, Scan another shelf (asks for the location), is in the
	 * bottom bar, in reach under any list (#213). The session was cleared on the way here, so a reload (nothing left to show) goes Home.
	 */
	const done = $derived(shelfSubmit.done);
	const shelf = new ShelfDone();
	const rows = $derived(done ? shelf.rows(done) : []);
	const untagged = $derived(done ? shelf.untagged(done) : []);
	const nextPrint = $derived(done ? shelf.nextPrint(done).length : 0);
	const words = $derived(
		done ? doneWords({ ...done, tagged: shelf.tagged(done) }) : { heading: '', detail: null }
	);

	let moving = $state(false);
	const movable = $derived(done ? shelf.movable(done).length : 0);

	onMount(() => {
		if (!shelfSubmit.done) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			void goto(resolveNavHref('/'), { replaceState: true });
			return;
		}
		void shelf.load(shelfSubmit.done);
		// So that the click on Print tags can start at once.
		void printerSettings.ensureLoaded();
	});

	// A move's Undo, or any other write: the items (and so the shelf) may be elsewhere now.
	let writesSeen = itemWriteSignal.version;
	$effect(() => {
		const version = itemWriteSignal.version;
		if (version === writesSeen) return;
		writesSeen = version;
		untrack(() => shelfSubmit.done && void shelf.load(shelfSubmit.done));
	});

	function go(href: string): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(href));
	}
</script>

{#if done}
	<div class="flex flex-col items-center space-y-lg py-lg text-center font-interface text-ink">
		<CircleCheck size={56} class="text-brass-ink" aria-hidden="true" />
		<div class="space-y-xs">
			<h2 class="text-card-name">{words.heading}</h2>
			{#if words.detail}
				<p class="text-body text-ink-faded">{words.detail}</p>
			{/if}
		</div>
		<div class="w-full text-left">
			<DrawerList ariaLabel="Items">
				{#each rows as row (row.id)}
					<DrawerEntry
						name={row.name}
						sub={row.updated ? 'Updated' : undefined}
						callNumber={row.assetId}
						photo={thumbnailUrl(row.id, row.photoId)}
						href={resolveNavHref(`/items/${row.id}`)}
					/>
				{/each}
			</DrawerList>
		</div>
		{#if shelf.unread}
			<div class="flex flex-wrap items-center justify-center gap-x-sm">
				<p class="text-label text-ink-faded">Couldn't read all the items.</p>
				<Button variant="text" size="sm" onclick={() => void shelf.load(done)}>Retry</Button>
			</div>
		{/if}
		{#if untagged.length > 0}
			<div class="w-full space-y-sm">
				<p class="text-body">{untagged.length} not tagged</p>
				<CeilingWarning class="justify-center" />
				<Button
					variant="line"
					full
					disabled={bulkPrintTags.printing}
					onclick={() => void shelf.printTags(done)}
				>
					<Printer size={18} aria-hidden="true" />
					{nextPrint < untagged.length ? `Print the first ${nextPrint} tags` : 'Print tags'}
				</Button>
			</div>
		{/if}
		<div class="flex w-full flex-col gap-sm">
			<Button variant="line" full onclick={() => void scanMoreHere(done.location.id)}>
				<Plus size={18} aria-hidden="true" />More in this location
			</Button>
			<Button variant="line" full onclick={() => go(`/locations/${done.location.id}`)}>
				<MapPin size={18} aria-hidden="true" />Open {locationName(done.location.path)}
			</Button>
			{#if movable > 0}
				<Button variant="line" full onclick={() => (moving = true)}>
					<Move size={18} aria-hidden="true" />Move all to…
				</Button>
			{/if}
			<Button variant="text" full onclick={() => go('/')}>
				<House size={16} aria-hidden="true" />Home
			</Button>
		</div>
	</div>

	<BottomBar class="font-interface">
		<Button variant="primary" full onclick={() => void scanAnotherShelf()}>
			<Layers size={18} aria-hidden="true" />Scan another shelf
		</Button>
	</BottomBar>

	<LocationPickerSheet
		bind:open={moving}
		itemName="{movable} {movable === 1 ? 'item' : 'items'}"
		currentId={done.location.id}
		onpick={async (id) => {
			const found = locationStore.flatList.find((f) => f.location.id === id);
			const name = found?.location.name ?? 'the location';
			void shelf.moveAll(done, { id, name, path: locationStore.pathOf(id) ?? name });
			return true;
		}}
	/>
{/if}
