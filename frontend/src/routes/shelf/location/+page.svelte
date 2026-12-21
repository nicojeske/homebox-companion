<script lang="ts">
	import { page } from '$app/state';
	import LocationStep from '$lib/components/shelf/LocationStep.svelte';
	import { pickShelfLocation } from '$lib/shelf/navigate';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
</script>

<LocationStep
	preset={page.url.searchParams.get('location')}
	sessionLocation={shelfSession.location}
	onpick={pickShelfLocation}
/>
