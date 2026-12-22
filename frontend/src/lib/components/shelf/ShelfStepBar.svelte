<script lang="ts">
	import { SHELF_STEPS, type ShelfStep } from '$lib/services/shelfSessionStore';

	/**
	 * The shelf scan's step bar (spec #46): three labelled bars, "1 · Location", "2 · Capture",
	 * "3 · Review", filled up to the current step. On every step.
	 */
	let { step }: { step: ShelfStep } = $props();
	const current = $derived(SHELF_STEPS.indexOf(step));
	const LABELS: Record<ShelfStep, string> = {
		location: 'Location',
		capture: 'Capture',
		review: 'Review',
	};
</script>

<ol
	class="mb-lg flex gap-sm font-interface"
	aria-label="Step {current + 1} of {SHELF_STEPS.length}"
>
	{#each SHELF_STEPS as s, i (s)}
		<li class="flex-1" aria-current={s === step ? 'step' : undefined}>
			<div
				class="h-1 rounded-round {i <= current ? 'bg-brass-fill' : 'bg-card-edge'}"
				aria-hidden="true"
			></div>
			<div
				class="mt-xs text-caption uppercase tracking-wide {s === step
					? 'text-brass-ink'
					: 'text-ink-pencil'}"
			>
				{i + 1} · {LABELS[s]}
			</div>
		</li>
	{/each}
</ol>
