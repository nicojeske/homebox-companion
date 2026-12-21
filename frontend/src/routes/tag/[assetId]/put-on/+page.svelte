<script lang="ts">
	/**
	 * `/tag/[assetId]/put-on` (spec #39): "Put 001-312 on...". Pick an existing item to carry the
	 * tag number; not-Tagged items come first. Picking a Tagged item asks first (its old tag
	 * becomes spare). After the write the item page opens with a toast offering Undo.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '$lib/components/BackLink.svelte';
	import ItemPicker from '$lib/components/items/ItemPicker.svelte';
	import { replaceQuestion, type PickerItem } from '$lib/components/items/itemPicker';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { tagItem } from '$lib/services/tagItem';
	import { setHeaderTitle } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { assetIdNumber, formatAssetId } from '$lib/utils/assetId';
	import { applyRouteGuard } from '$lib/utils/routeGuard';

	/** The asset ID in its printed form, whatever shape the URL carries. */
	const assetId = $derived(
		formatAssetId(assetIdNumber(decodeURIComponent(page.params.assetId ?? '')))
	);

	// The header names the action (the button that led here); the number is in the section tab.
	$effect(() => setHeaderTitle('Tag an existing item'));

	let ready = $state(false);

	onMount(() => {
		void (async () => {
			await getInitPromise();
			if (applyRouteGuard({ auth: true })) ready = true;
		})();
	});

	async function pick(item: PickerItem) {
		await tagItem(item.id, assetId);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		await goto(resolveNavHref(`/items/${item.id}`));
	}
</script>

<svelte:head>
	<title>Put {assetId} on... - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto max-w-2xl pb-section font-interface text-ink">
	<BackLink href={`/tag/${assetId}`} label={assetId} />
	<SectionTab label="Put {assetId} on..." flush />
	{#if ready}
		<ItemPicker
			ariaLabel="Items to put {assetId} on"
			confirmFor={replaceQuestion(assetId)}
			onpick={pick}
		/>
	{/if}
</div>
