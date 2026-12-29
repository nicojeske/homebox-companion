<script lang="ts">
	import { ScanLine } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';

	/**
	 * The choice in place of a step when a way in meets an open shelf scan (spec #46): Continue
	 * scanning that session's shelf, or Start new (at the way in's location when it names one),
	 * which asks first because it discards the session.
	 */
	interface Props {
		/** The existing session's location, as a path ("Garage › Shelf 2"). */
		path: string;
		/** When it was last touched ("2 hours ago"). */
		age: string;
		/** The location the way in named. */
		newPath?: string;
		oncontinue: () => void;
		onstartnew: () => void;
	}

	let { path, age, newPath, oncontinue, onstartnew }: Props = $props();
	let confirming = $state(false);
</script>

<div
	class="mb-lg flex flex-wrap items-center gap-gutter rounded-card border border-card-edge bg-card-stock p-gutter font-interface text-body text-ink"
>
	<ScanLine size={18} class="shrink-0 text-brass-ink" aria-hidden="true" />
	<p class="min-w-0 flex-1 break-words">A shelf scan of {path} is open, from {age}.</p>
	<Button variant="primary" size="sm" onclick={oncontinue}>
		Continue scanning {path}
	</Button>
	<Button variant="line" size="sm" onclick={() => (confirming = true)}>
		{newPath ? `Start new in ${newPath}` : 'Start new'}
	</Button>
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
