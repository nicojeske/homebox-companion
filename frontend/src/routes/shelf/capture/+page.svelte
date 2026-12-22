<script lang="ts">
	import ShelfCaptureStep from '$lib/components/shelf/ShelfCaptureStep.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { goToStep } from '$lib/shelf/navigate';
	import { shelfAnalysis } from '$lib/workflows/shelfAnalysis.svelte';

	/** Find items: read every unread tile, then open Review (a failed tile shows there). */
	async function find(): Promise<void> {
		const summary = await shelfAnalysis.run();
		if (summary.cancelled) return;
		if (summary.failed > 0 && summary.read + summary.empty === 0)
			showToast('No tile could be read. Review has Retry for each.', 'warning');
		await goToStep('review');
	}
</script>

<ShelfCaptureStep
	onfind={() => void find()}
	finding={shelfAnalysis.running ? { done: shelfAnalysis.done, total: shelfAnalysis.total } : null}
	oncancel={() => shelfAnalysis.cancel()}
	onback={() => void goToStep('review')}
/>
