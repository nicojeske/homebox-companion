<script lang="ts">
	import { Check } from 'lucide-svelte';

	interface Props {
		currentStep: number;
		totalSteps?: number;
	}

	let { currentStep, totalSteps = 4 }: Props = $props();

	const steps = $derived(Array.from({ length: totalSteps }, (_, i) => i + 1));
</script>

<div
	class="mb-section flex items-center justify-center gap-sm font-interface"
	role="img"
	aria-label="Step {currentStep} of {totalSteps}"
>
	{#each steps as step (step)}
		{@const index = step - 1}
		{#if index > 0}
			<!-- Connecting line between steps -->
			<span
				class="h-[2px] max-w-12 flex-1 transition-colors duration-300 {step <= currentStep
					? step === currentStep
						? 'bg-brass-fill'
						: 'bg-ink-faded'
					: 'bg-ruled-line'}"
			></span>
		{/if}
		<!-- Step marker -->
		<span
			class="flex h-9 w-9 items-center justify-center rounded-round text-label font-bold tabular-nums transition-colors duration-300 {step ===
			currentStep
				? 'bg-brass-fill text-on-brass shadow-task-frame'
				: step < currentStep
					? 'border border-ink-faded bg-tab-ledge text-ink'
					: 'border border-card-edge bg-oak-raised text-ink-faded'}"
		>
			{#if step < currentStep}
				<Check size={18} />
			{:else}
				{step}
			{/if}
		</span>
	{/each}
</div>
