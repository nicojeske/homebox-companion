<script lang="ts">
	/**
	 * `/tag/[assetId]` (spec #39): the asset ID page. Two or more holders show the shared form
	 * ("2 things carry 001-044", each holder opening its page, a note that this is a Shared asset
	 * ID problem); a printed tag number that nothing holds is the spare asset tag page. One holder
	 * opens its own page. Reachable on mouse devices by URL. State is read here once per visit
	 * (holders and the Next tag number); the decision is `tagPageView`.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { MapPin, TriangleAlert } from 'lucide-svelte';
	import { entities, type EntityHolder } from '$lib/api/entities';
	import { readNextTag } from '$lib/scan/lookup';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { rowItemOf } from '$lib/components/items/itemRow';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import Button from '$lib/components/Button.svelte';
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { resolveNavHref } from '$lib/navigation/config';
	import { openDecision } from '$lib/scan/scanRouter.svelte';
	import { pathLine, tagPageView, type TagPageView } from '$lib/scan/tagPage';
	import { searchHref } from '$lib/search/params';
	import { setHeaderTitle } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { assetIdNumber, formatAssetId } from '$lib/utils/assetId';
	import { errorMessage } from '$lib/utils/errorMessage';
	import { applyRouteGuard } from '$lib/utils/routeGuard';

	/** The asset ID in its printed form, whatever shape the URL carries. */
	const assetId = $derived(
		formatAssetId(assetIdNumber(decodeURIComponent(page.params.assetId ?? '')))
	);

	$effect(() => setHeaderTitle(assetId));

	let view = $state<TagPageView | null>(null);
	let loadError = $state<string | null>(null);

	/** Go to an app path (resolved with the base path). */
	function go(path: string) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		return goto(resolveNavHref(path));
	}

	function open(holder: EntityHolder) {
		return openDecision(
			holder.isLocation
				? { open: 'location', locationId: holder.id, name: holder.name }
				: { open: 'item', itemId: holder.id }
		);
	}

	onMount(() => {
		const controller = new AbortController();
		void (async () => {
			await getInitPromise();
			if (!applyRouteGuard({ auth: true })) return;
			try {
				const { holders } = await entities.holdersOf(assetId, controller.signal);
				// Only a number nobody holds needs the Next tag number.
				const nextTag = holders.length === 0 ? await readNextTag() : null;
				if (controller.signal.aborted) return;
				const next = tagPageView(assetId, holders, nextTag);
				if (next.view === 'holder') {
					await open(next.holder);
					return;
				}
				view = next;
			} catch (err) {
				if (!controller.signal.aborted) loadError = errorMessage(err, 'Something went wrong');
			}
		})();
		return () => {
			controller.abort();
		};
	});
</script>

<svelte:head>
	<title>{assetId} - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto max-w-2xl pb-section font-interface text-ink">
	{#if loadError}
		<NeedsLookNote>
			<span class="flex items-start gap-sm">
				<TriangleAlert size={18} class="mt-hairline shrink-0 text-ink-faded" aria-hidden="true" />
				<span>Could not look up {assetId}: {loadError}</span>
			</span>
		</NeedsLookNote>
	{:else if !view}
		<Skeleton />
	{:else if view.view === 'shared'}
		{@const v = view}
		<SectionTab label="Shared asset ID" flush />
		<IndexCard lift={false}>
			{#snippet head()}
				<span class="font-record text-call-number text-ink">{v.assetId}</span>
			{/snippet}
			<h1 class="pt-xs text-card-name font-bold">
				{v.holders.length} things carry {v.assetId}
			</h1>
			<p class="text-label text-ink-faded">
				Scanning the tag cannot say which one it belongs on. Cleanup can fix this.
			</p>
			<div class="mt-md">
				<Button variant="primary" onclick={() => go(cleanupHref('shared', v.assetId))}
					>Choose the one</Button
				>
			</div>
		</IndexCard>
		<div class="mt-md">
			<DrawerList ariaLabel="Things carrying {v.assetId}">
				{#each v.holders as h (h.id)}
					{#if h.isLocation}
						<DrawerEntry
							name={h.name}
							sub={pathLine(h) || undefined}
							callNumber={h.assetId}
							photo={thumbnailUrl(h.id, h.thumbnailId) ?? undefined}
							photoIcon={MapPin}
							onclick={() => void open(h)}
						/>
					{:else}
						<ItemRow item={rowItemOf(h)} href={resolveNavHref(`/items/${h.id}`)} />
					{/if}
				{/each}
			</DrawerList>
		</div>
	{:else if view.view === 'spare'}
		{@const v = view}
		<SectionTab label="Spare asset tag" flush />
		<IndexCard lift={false}>
			{#snippet head()}
				<span class="font-record text-call-number text-ink">{v.assetId}</span>
			{/snippet}
			<h1 class="pt-xs text-card-name font-bold">Spare asset tag · on nothing yet</h1>
			<p class="text-label text-ink-faded">
				This tag is printed but no item carries {v.assetId}.
			</p>
			<div class="mt-md flex flex-wrap gap-sm">
				<Button variant="primary" onclick={() => go(`/add?tag=${encodeURIComponent(v.assetId)}`)}
					>New item with this tag</Button
				>
				<Button variant="line" onclick={() => go(`/tag/${v.assetId}/put-on`)}
					>Tag an existing item</Button
				>
			</div>
		</IndexCard>
	{:else if view.view === 'not-a-tag'}
		{@const v = view}
		<SectionTab label="Asset ID" flush />
		<IndexCard lift={false}>
			{#snippet head()}
				<span class="font-record text-call-number text-ink">{v.assetId}</span>
			{/snippet}
			<p class="pt-xs text-body">{v.why}</p>
			{#if v.checkPrinter}
				<p class="pt-xs text-label text-ink-faded">
					It can't go on an item: the printer could hand the number out again. If the tag really
					exists, check the Next tag number in the
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
					<a
						href="{resolveNavHref('/settings')}#settings-printer"
						class="inline-block min-h-touch py-md font-semibold text-brass-ink underline"
						>Printer settings</a
					>.
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</p>
			{/if}
			<div class="mt-md">
				<Button variant="text" onclick={() => go(searchHref({ q: v.assetId }))}
					>Search for it</Button
				>
			</div>
		</IndexCard>
	{/if}
</div>
