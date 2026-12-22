<script lang="ts">
	import { RefreshCcw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import type { TellResult } from '$lib/workflows/quickAddAi.svelte';
	import type { FieldsSession } from './fieldsSession';

	/**
	 * Tell the AI (spec #46, #174): a note on the form ("it's a 10 mm socket", "a spare part for
	 * the dishwasher"). The note stays in the box and goes with every look at the photos; Tell
	 * the AI asks `/correct` with it now. `ontold` gets what happened ('split' is the host's).
	 */
	let { session, ontold }: { session: FieldsSession; ontold?: (result: TellResult) => void } =
		$props();

	const form = $derived(session.form);
	const telling = $derived(session.ai.telling);

	async function submit(): Promise<void> {
		if (!form.aiNote.trim() || telling) return;
		const result = await session.tellAi();
		if (result === 'applied') showToast('Updated from your note', 'success');
		else if (result === 'nothing') showToast('The AI had nothing to change', 'info');
		else if (result === 'failed') showToast("Couldn't reach the AI", 'error');
		ontold?.(result);
	}
</script>

<section class="rounded-card border border-card-edge bg-card-stock p-lg" aria-labelledby="tell-ai">
	<h3 id="tell-ai" class="text-label font-semibold text-ink">Tell the AI</h3>
	<p class="mt-xs text-caption text-ink-faded">
		What's wrong, or what it should know. It goes with every look at the photos.
	</p>
	<textarea
		bind:value={form.aiNote}
		rows="2"
		maxlength="2000"
		aria-label="Note for the AI"
		placeholder="e.g. it's a 10 mm socket, or a spare part for the dishwasher"
		class="input mt-sm resize-none"
		disabled={telling}
	></textarea>
	<div class="mt-sm">
		<Button
			variant="line"
			full
			onclick={() => void submit()}
			loading={telling}
			disabled={telling || !form.aiNote.trim()}
		>
			<RefreshCcw size={16} strokeWidth={2} />
			<span>{telling ? 'Asking the AI…' : 'Tell the AI'}</span>
		</Button>
	</div>
</section>
