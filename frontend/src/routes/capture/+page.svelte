<script lang="ts">
	/**
	 * The old scan flow is gone (spec #46): Scan a shelf lives at `/shelf/*`. Old links and
	 * bookmarks land on its first step; on a mouse device `/shelf` sends them Home.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	onMount(() => void goto(resolve('/shelf/location'), { replaceState: true }));
</script>

<p class="font-interface text-label text-ink-faded" role="status">Opening Scan a shelf…</p>
