<script lang="ts">
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { items as itemsApi, type ItemContent } from '$lib/api/items';
	import { resolveNavHref } from '$lib/navigation/config';
	import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
	import { createLogger } from '$lib/utils/logger';

	/**
	 * What is inside a container item (#213 M14): the items directly in it, gone ones left out, each
	 * opening its page. Nothing at all for an item with nothing inside. Read again after a write
	 * elsewhere (a bulk run, an Undo).
	 */
	let { itemId }: { itemId: string } = $props();

	const log = createLogger({ prefix: 'ItemContents' });

	/** The list and the item it is of: the last item's never shows under the next. */
	let found = $state.raw<{ of: string; items: ItemContent[] } | null>(null);
	const inside = $derived(found?.of === itemId ? found.items : []);

	$effect(() => {
		const id = itemId;
		void itemWriteSignal.version;
		const controller = new AbortController();
		void (async () => {
			try {
				const { items } = await itemsApi.contents(id, controller.signal);
				if (!controller.signal.aborted) found = { of: id, items };
			} catch (err) {
				log.debug('The contents did not load:', err);
			}
		})();
		return () => controller.abort();
	});
</script>

{#if inside.length > 0}
	<section aria-label="Inside">
		<SectionTab label="Inside" count={inside.length} flush />
		<DrawerList ariaLabel="Inside this item">
			{#each inside as child (child.id)}
				<DrawerEntry
					name={child.name}
					quantity={child.quantity}
					photo={thumbnailUrl(child.id, child.thumbnailId)}
					href={resolveNavHref(`/items/${encodeURIComponent(child.id)}`)}
				/>
			{/each}
		</DrawerList>
	</section>
{/if}
