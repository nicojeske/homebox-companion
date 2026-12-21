<script lang="ts">
	/**
	 * `/barcode/[code]/put-on` (spec #39): "Put 4006381333931 on...". Pick an existing item to
	 * carry the product barcode; items whose name matches the looked-up title come first. An item
	 * with a different barcode asks first. After the write the item page opens with an Undo toast.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { barcode } from '$lib/api/barcode';
	import { items as itemsApi } from '$lib/api/items';
	import BackLink from '$lib/components/BackLink.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import ItemPicker from '$lib/components/items/ItemPicker.svelte';
	import {
		fromRecent,
		fromSearch,
		replaceBarcodeQuestion,
		titleMatchFirst,
		type PickerItem,
	} from '$lib/components/items/itemPicker';
	import { similarNamesQuery } from '$lib/scan/barcodeResult';
	import { findSimilarItems } from '$lib/scan/similarNames';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { barcodeOf, putBarcode } from '$lib/services/putBarcode';
	import { setHeaderTitle } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { applyRouteGuard } from '$lib/utils/routeGuard';

	const code = $derived(decodeURIComponent(page.params.code ?? ''));

	// The header names the action (the button that led here); the code is in the section tab.
	$effect(() => setHeaderTitle('Put on an existing item'));

	let ready = $state(false);
	/** The looked-up product (from the server's cache: the barcode page just asked). */
	let product = $state<{ title: string; brand: string | null } | null>(null);
	let question = $state<{ title: string; message: string; confirmLabel: string } | null>(null);
	let answer: ((replace: boolean) => void) | null = null;

	onMount(() => {
		void (async () => {
			await getInitPromise();
			if (!applyRouteGuard({ auth: true })) return;
			try {
				product = similarNamesQuery(await barcode.lookup(code));
			} catch {
				// no title: the list keeps its order
			}
			ready = true;
		})();
	});

	function ask(oldCode: string): Promise<boolean> {
		question = replaceBarcodeQuestion(oldCode, code);
		return new Promise((resolve) => {
			answer = resolve;
		});
	}

	function settle(replace: boolean) {
		question = null;
		answer?.(replace);
		answer = null;
	}

	async function pick(item: PickerItem) {
		const current = barcodeOf((await itemsApi.get(item.id)).fields);
		let replace = false;
		if (current !== null && current !== code) {
			if (!(await ask(current))) return;
			replace = true;
		}
		await putBarcode(item.id, code, { replace });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		await goto(resolveNavHref(`/items/${item.id}`));
	}

	const rank = $derived(titleMatchFirst(product?.title, product?.brand));

	/** Empty query: items found by the title's words, then the recently added ones. */
	async function startItems(signal: AbortSignal): Promise<PickerItem[]> {
		const [similar, recent] = await Promise.all([
			product
				? findSimilarItems(
						product.title,
						product.brand,
						async (q) => (await itemsApi.search({ q, pageSize: 8, signal })).items
					)
				: Promise.resolve([]),
			itemsApi.recent(signal),
		]);
		const seen = new Set(similar.map((item) => item.id));
		return [
			...similar.map((item) => fromSearch(item)),
			...recent.filter((item) => !seen.has(item.id)).map(fromRecent),
		];
	}
</script>

<svelte:head>
	<title>Put {code} on... - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto max-w-2xl pb-section font-interface text-ink">
	<BackLink href={`/barcode/${code}`} label={code} />
	<SectionTab label="Put {code} on..." flush />
	{#if ready}
		<ItemPicker
			ariaLabel="Items to put {code} on"
			{rank}
			{startItems}
			mark={() => null}
			onpick={pick}
		/>
	{/if}
</div>

<ConfirmDialog
	open={question !== null}
	title={question?.title ?? ''}
	message={question?.message ?? ''}
	confirmLabel={question?.confirmLabel ?? 'Confirm'}
	onConfirm={() => settle(true)}
	onCancel={() => settle(false)}
/>
