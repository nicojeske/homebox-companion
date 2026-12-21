<script lang="ts">
	import type { BarcodeLookup } from '$lib/api/barcode';
	import { canLookUpAgain } from '$lib/scan/barcodeResult';
	import { FOCUS_RING } from '$lib/components/partStyles';

	/**
	 * The Lookup card (spec #42): what the product barcode lookup found. A hit shows the title and
	 * brand beside the stock image, marked "stock image, not attached" (it is a preview only and
	 * never goes onto the item). A miss, the daily limit or an error says so; the barcode stays.
	 * "Look up again" is Scanning everywhere's link, offered on a cached answer.
	 */
	interface Props {
		lookup: BarcodeLookup;
		loading?: boolean;
		onagain: () => void;
	}

	let { lookup, loading = false, onagain }: Props = $props();

	const product = $derived(lookup.status === 'hit' ? lookup.product : null);
	const words = $derived(
		lookup.status === 'limit_reached'
			? 'Lookup limit reached for today'
			: lookup.status === 'error'
				? 'Lookup is not available right now'
				: 'Lookup found nothing'
	);
</script>

<section
	data-testid="lookup-card"
	aria-label="Lookup"
	class="flex items-start gap-md rounded-card border border-card-edge bg-card-stock px-lg py-sm font-interface text-ink"
>
	{#if product?.image_url}
		<figure class="m-0 flex w-16 shrink-0 flex-col items-center gap-xs">
			<img
				src={product.image_url}
				alt=""
				class="size-16 rounded-control border border-card-edge object-contain"
				referrerpolicy="no-referrer"
			/>
			<figcaption class="text-center text-caption text-ink-faded">
				stock image, not attached
			</figcaption>
		</figure>
	{/if}
	<div class="flex min-w-0 flex-1 flex-col gap-xs">
		{#if product}
			<p class="m-0 text-slip font-semibold">{product.title}</p>
			{#if product.brand}<p class="m-0 text-label text-ink-faded">{product.brand}</p>{/if}
		{:else}
			<p class="m-0 text-label">{words}</p>
		{/if}
		{#if loading}
			<p class="m-0 text-label text-ink-faded">Looking up…</p>
		{:else if canLookUpAgain(lookup)}
			<button
				type="button"
				onclick={onagain}
				class="min-h-touch self-start rounded-tag text-label text-brass-ink underline underline-offset-2 {FOCUS_RING}"
			>
				Look up again
			</button>
		{/if}
	</div>
</section>
