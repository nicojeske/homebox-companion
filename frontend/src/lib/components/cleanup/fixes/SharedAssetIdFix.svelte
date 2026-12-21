<script lang="ts">
	/**
	 * Shared asset ID: Choose the one. Opens the carrier view in Cleanup (`/cleanup/shared/<number>`),
	 * where Tag is on this one and On none of them live.
	 */
	import { goto } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { FixProps } from './types';

	let { look }: FixProps = $props();

	function open(): void {
		if (!look.sharedAssetId) return;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved here
		void goto(resolveNavHref(cleanupHref('shared', look.sharedAssetId.assetId)));
	}
</script>

{#if look.sharedAssetId}
	<Button variant="line" size="sm" onclick={open}>Choose the one</Button>
{/if}
