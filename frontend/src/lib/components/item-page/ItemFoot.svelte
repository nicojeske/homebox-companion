<script lang="ts">
	import { ExternalLink, Trash2 } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The foot of the item page: Open in Homebox as a small link, and Delete alone behind a
	 * hairline. Delete opens the page's Delete sheet (Mark gone instead first).
	 */
	interface Props {
		item: ItemDetail;
		/** The Homebox web app's URL; no link without it. */
		homeboxUrl: string | null;
		/** Delete was pressed: the page opens the Delete sheet. */
		ondelete: () => void;
	}

	let { item, homeboxUrl, ondelete }: Props = $props();
</script>

<footer
	class="mt-isolate flex flex-wrap items-center justify-between gap-md border-t border-ruled-line pt-lg"
>
	{#if homeboxUrl}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- an external link to Homebox -->
		<a
			href="{homeboxUrl}/item/{encodeURIComponent(item.id)}"
			target="_blank"
			rel="noopener noreferrer"
			class="inline-flex min-h-touch items-center gap-xs rounded-tag text-label text-brass-ink hover:underline {FOCUS_RING}"
		>
			<ExternalLink size={14} />
			Open in Homebox
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{:else}
		<span></span>
	{/if}
	<Button variant="danger" size="sm" onclick={ondelete}>
		<Trash2 size={16} />
		Delete
	</Button>
</footer>
