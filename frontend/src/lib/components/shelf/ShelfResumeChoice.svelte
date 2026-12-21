<script lang="ts">
	import { ScanLine } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';

	/**
	 * The inline choice above a step when a way in names a location and a shelf scan already
	 * exists (spec #46): Continue scanning that session's shelf, or Start new, which asks first
	 * because it discards the session.
	 */
	interface Props {
		/** The existing session's location, as a path ("Garage › Shelf 2"). */
		path: string;
		oncontinue: () => void;
		onstartnew: () => void;
	}

	let { path, oncontinue, onstartnew }: Props = $props();
	let confirming = $state(false);
</script>

<div
	class="mb-lg flex flex-wrap items-center gap-gutter rounded-card border border-card-edge bg-card-stock p-gutter font-interface text-body text-ink"
>
	<ScanLine size={18} class="shrink-0 text-brass-ink" aria-hidden="true" />
	<p class="min-w-0 flex-1">A shelf scan is already open.</p>
	<Button variant="primary" size="sm" onclick={oncontinue}>
		Continue scanning {path}
	</Button>
	<Button variant="line" size="sm" onclick={() => (confirming = true)}>Start new</Button>
</div>

<ConfirmDialog
	open={confirming}
	title="Start a new shelf scan?"
	message="The photos and items of the shelf scan you have open are thrown away."
	confirmLabel="Start new"
	danger
	onConfirm={() => {
		confirming = false;
		onstartnew();
	}}
	onCancel={() => (confirming = false)}
/>
