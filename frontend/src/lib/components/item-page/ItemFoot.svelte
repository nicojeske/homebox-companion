<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ExternalLink, Trash2 } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The foot of the item page: Open in Homebox as a small link, and Delete alone behind a
	 * hairline (today's confirm; the Delete sheet with Mark gone instead replaces it in T8).
	 */
	interface Props {
		item: ItemDetail;
		/** The Homebox web app's URL; no link without it. */
		homeboxUrl: string | null;
	}

	let { item, homeboxUrl }: Props = $props();

	let confirming = $state(false);
	let deleting = $state(false);

	async function confirmDelete(): Promise<void> {
		deleting = true;
		try {
			const ok = await itemDetailWorkflow.deleteItemPermanently();
			if (ok) await goto(resolve('/browse'));
		} finally {
			deleting = false;
			confirming = false;
		}
	}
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
	<Button variant="danger" size="sm" onclick={() => (confirming = true)}>
		<Trash2 size={16} />
		Delete
	</Button>
</footer>

<ConfirmDialog
	open={confirming}
	title="Delete Item"
	message={`Delete "${item.name}"? This cannot be undone.`}
	confirmLabel="Delete"
	danger
	onConfirm={confirmDelete}
	onCancel={() => (confirming = false)}
/>

{#if deleting}
	<div class="fixed inset-0 z-modal flex items-center justify-center bg-oak/60">
		<Loader message="Deleting…" />
	</div>
{/if}
