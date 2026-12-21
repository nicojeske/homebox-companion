<script lang="ts">
	/**
	 * The item picker (spec #39): a search field and a drawer of items to choose one from. Empty
	 * query lists the recently added items, otherwise Homebox's own search. Reused by "Tag an
	 * existing item" and "Put on an existing item" (barcodes); what differs is passed in:
	 * - `rank`: orders the list (default: not-Tagged items first).
	 * - `mark`: a short label drawn on a row (default: "not tagged").
	 * - `confirmFor`: a question to answer before a pick goes through (default: none).
	 * - `startItems`: the list for an empty query (default: the recently added items).
	 * - `onpick`: the write; the picker shows a busy state and any error it throws.
	 */
	import { onMount } from 'svelte';
	import { Search } from 'lucide-svelte';
	import { items as itemsApi } from '$lib/api/items';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import {
		fromRecent,
		fromSearch,
		notTaggedFirst,
		notTaggedMark,
		type PickerConfirmFor,
		type PickerItem,
		type PickerMark,
		type PickerRank,
	} from './itemPicker';

	interface Props {
		ariaLabel?: string;
		rank?: PickerRank;
		mark?: PickerMark;
		confirmFor?: PickerConfirmFor;
		startItems?: (signal: AbortSignal) => Promise<PickerItem[]>;
		onpick: (item: PickerItem) => void | Promise<void>;
	}

	let {
		ariaLabel = 'Pick an item',
		rank = notTaggedFirst,
		mark = notTaggedMark,
		confirmFor = () => null,
		startItems = async (signal) => (await itemsApi.recent(signal)).map(fromRecent),
		onpick,
	}: Props = $props();

	const SEARCH_DELAY_MS = 250;

	let query = $state('');
	let results = $state<PickerItem[] | null>(null);
	let failed = $state<string | null>(null);
	let pending = $state<PickerItem | null>(null);
	let busy = $state(false);
	let pickError = $state<string | null>(null);
	let thumbs = $state<Record<string, string>>({});

	const ranked = $derived(results ? rank(results, query.trim()) : null);
	const question = $derived(pending ? confirmFor(pending) : null);

	let controller: AbortController | null = null;
	const revokers: (() => void)[] = [];

	async function load(text: string) {
		controller?.abort();
		const mine = (controller = new AbortController());
		failed = null;
		try {
			const found = text ? await searchRows(text, mine.signal) : await startItems(mine.signal);
			if (mine.signal.aborted) return;
			results = found;
			for (const item of found) {
				if (!item.thumbnailId || thumbs[item.id]) continue;
				itemsApi
					.getThumbnail(item.id, item.thumbnailId, { signal: mine.signal, width: 256 })
					.then((res) => {
						if (mine.signal.aborted) return res.revoke();
						revokers.push(res.revoke);
						thumbs[item.id] = res.url;
					})
					.catch(() => {
						// the stand-in tile stays
					});
			}
		} catch (err) {
			if (mine.signal.aborted) return;
			failed = errorMessage(err, 'Something went wrong');
			results = [];
		}
	}

	/** Homebox's search, each row with its full location path (from the location tree). */
	async function searchRows(text: string, signal: AbortSignal): Promise<PickerItem[]> {
		const [result] = await Promise.all([
			itemsApi.search({ q: text, pageSize: 25, signal }),
			locationStore.flatList.length > 0
				? Promise.resolve()
				: locationNavigator.loadTree().catch(() => {
						// rows fall back to the direct location
					}),
		]);
		return result.items.map((r) => fromSearch(r, locationPath));
	}

	function locationPath(locationId: string): string | undefined {
		return locationStore.flatList.find((f) => f.location.id === locationId)?.path;
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	function onInput() {
		clearTimeout(timer);
		timer = setTimeout(() => void load(query.trim()), SEARCH_DELAY_MS);
	}

	onMount(() => {
		void load('');
		return () => {
			clearTimeout(timer);
			controller?.abort();
			revokers.forEach((r) => r());
		};
	});

	async function commit(item: PickerItem) {
		pending = null;
		busy = true;
		pickError = null;
		try {
			await onpick(item);
		} catch (err) {
			pickError = errorMessage(err, 'Something went wrong');
		} finally {
			busy = false;
		}
	}

	function pick(item: PickerItem) {
		if (busy) return;
		if (confirmFor(item)) pending = item;
		else void commit(item);
	}
</script>

<div class="font-interface text-ink">
	<div class="relative mb-md" role="search">
		<Search
			size={18}
			class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
			aria-hidden="true"
		/>
		<input
			type="search"
			bind:value={query}
			oninput={onInput}
			aria-label="Search items"
			placeholder="Search items"
			autocomplete="off"
			class="focus-visible:outline-brass min-h-touch w-full rounded-control border border-card-edge bg-oak-raised pl-isolate pr-md text-body text-ink placeholder:text-ink-faded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
		/>
	</div>

	{#if pickError}
		<div class="mb-md">
			<NeedsLookNote>{pickError}</NeedsLookNote>
		</div>
	{/if}

	{#if ranked === null}
		<div role="status" aria-label="Loading items" class="space-y-sm">
			{#each Array(4) as _, i (i)}
				<Skeleton height="42px" />
			{/each}
		</div>
	{:else if failed}
		<NeedsLookNote>Could not load items: {failed}</NeedsLookNote>
	{:else if ranked.length === 0}
		<p class="text-body text-ink-faded">
			{query.trim() ? 'No items match.' : 'Nothing added yet.'}
		</p>
	{:else}
		<DrawerList {ariaLabel}>
			{#each ranked as item (item.id)}
				<DrawerEntry
					name={item.name}
					sub={item.sub}
					callNumber={item.assetId}
					mark={mark(item)}
					photo={thumbs[item.id]}
					onclick={() => pick(item)}
				/>
			{/each}
		</DrawerList>
	{/if}
</div>

<ConfirmDialog
	open={pending !== null && question !== null}
	title={question?.title ?? ''}
	message={question?.message ?? ''}
	confirmLabel={question?.confirmLabel ?? 'Confirm'}
	onConfirm={() => pending && void commit(pending)}
	onCancel={() => (pending = null)}
/>
