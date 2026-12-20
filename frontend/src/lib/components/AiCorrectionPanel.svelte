<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ChevronDown, RefreshCcw } from 'lucide-svelte';
	import Button from './Button.svelte';
	import AnalysisProgressBar from './AnalysisProgressBar.svelte';

	interface Props {
		expanded: boolean;
		loading: boolean;
		onToggle: () => void;
		onCorrect: (prompt: string) => void;
	}

	let { expanded, loading, onToggle, onCorrect }: Props = $props();

	let correctionPrompt = $state('');

	function handleCorrect() {
		if (correctionPrompt.trim()) {
			onCorrect(correctionPrompt);
			correctionPrompt = '';
		}
	}
</script>

<div class="border-t border-card-edge pt-lg">
	<button
		type="button"
		class="flex min-h-touch w-full items-center gap-sm font-interface text-label text-ink-faded transition-colors hover:text-ink"
		onclick={onToggle}
	>
		<ChevronDown class="transition-transform {expanded ? 'rotate-180' : ''}" size={16} />
		<span>AI Correction</span>
	</button>

	{#if expanded}
		<div class="mt-md space-y-md" transition:slide={{ duration: 200 }}>
			{#if loading}
				<AnalysisProgressBar current={0} total={1} message="Correcting with AI..." />
			{:else}
				<p class="font-interface text-caption text-ink-faded">
					Tell the AI what's wrong and it will re-analyze the image
				</p>
				<textarea
					bind:value={correctionPrompt}
					placeholder="e.g., 'The brand is Sony, not Samsung' or 'This is a multimeter, not a voltmeter'"
					rows="2"
					class="input resize-none"
				></textarea>
				<Button
					variant="line"
					full
					onclick={handleCorrect}
					{loading}
					disabled={loading || !correctionPrompt.trim()}
				>
					<RefreshCcw size={16} strokeWidth={2} />
					<span>Correct with AI</span>
				</Button>
			{/if}
		</div>
	{/if}
</div>
