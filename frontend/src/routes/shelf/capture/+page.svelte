<script lang="ts">
	import { goToStep } from '$lib/shelf/navigate';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import Button from '$lib/components/Button.svelte';

	// Placeholder: the tiles come with the Capture ticket (#167).
	const path = $derived(shelfSession.location ? locationStore.pathOf(shelfSession.location) : null);
</script>

<div class="space-y-lg font-interface text-ink">
	<button
		type="button"
		class="flex w-full items-center gap-sm rounded-card bg-card-stock px-md py-sm text-left text-body"
		onclick={() => void goToStep('location')}
	>
		<span class="min-w-0 flex-1 truncate">{path ?? 'No location'}</span>
		<span class="text-brass-ink">Change</span>
	</button>
	<h2 class="text-card-name">Photograph what's here</h2>
	<p class="text-body text-ink-faded">Photos and tiles arrive here next.</p>
	<Button variant="primary" full onclick={() => void goToStep('review')}>Review</Button>
</div>
