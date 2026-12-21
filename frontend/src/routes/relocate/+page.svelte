<script lang="ts">
	/**
	 * `/relocate` is gone (spec #44): the Move task lives at `/move`. Old links and bookmarks land
	 * there; on a mouse device `/move` sends them Home.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	onMount(() => void goto(resolve('/move'), { replaceState: true }));
</script>

<p class="font-interface text-label text-ink-faded" role="status">Opening Move things…</p>
