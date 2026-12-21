<script lang="ts">
	import { RefreshCcw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';

	/**
	 * Tell the AI what's wrong (spec #46, #174): a note on the card form ("these are two
	 * cables", "it's a 10 mm socket") that `/correct` answers with the card's photos and fields.
	 * `ontell` runs it and says whether the note was used (then the field clears).
	 */
	let { telling, ontell }: { telling: boolean; ontell: (note: string) => Promise<boolean> } =
		$props();

	let note = $state('');

	async function submit(): Promise<void> {
		if (!note.trim() || telling) return;
		if (await ontell(note)) note = '';
	}
</script>

<section class="rounded-card border border-card-edge bg-card-stock p-lg" aria-labelledby="tell-ai">
	<h3 id="tell-ai" class="text-label font-semibold text-ink">Tell the AI what's wrong</h3>
	<p class="mt-xs text-caption text-ink-faded">
		It looks at the photos again. Fields you typed stay; it offers its answer on them.
	</p>
	<textarea
		bind:value={note}
		rows="2"
		aria-label="What's wrong"
		placeholder="e.g. these are two cables, or it's a 10 mm socket"
		class="input mt-sm resize-none"
		disabled={telling}
	></textarea>
	<div class="mt-sm">
		<Button
			variant="line"
			full
			onclick={() => void submit()}
			loading={telling}
			disabled={telling || !note.trim()}
		>
			<RefreshCcw size={16} strokeWidth={2} />
			<span>{telling ? 'Asking the AI…' : 'Tell the AI'}</span>
		</Button>
	</div>
</section>
