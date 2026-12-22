<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import type { ShelfThisIsIt } from '$lib/workflows/shelfThisIsIt.svelte';

	/**
	 * Update this item on a card (spec #46, #177): Quick-add's checklist of what the card can give the
	 * existing item, each line ticked. Apply on Submit all leaves the card out as "already have
	 * it"; nothing is written until Submit all.
	 */
	let { flow, onapply }: { flow: ShelfThisIsIt; onapply: () => void } = $props();
</script>

<Sheet open={flow.open} title="Update this item" onclose={() => flow.close()}>
	<div class="flex flex-col gap-md">
		<p class="text-body text-ink">
			Add this card to <span class="font-semibold">{flow.target?.name}</span>. Nothing it already
			has is overwritten.
		</p>
		{#if flow.lines.length === 0}
			<p class="text-body text-ink-faded">The card has nothing new to give it.</p>
		{:else}
			<ul class="flex flex-col">
				{#each flow.lines as line (line.key)}
					<li class="border-b border-ruled-line last:border-b-0">
						<label class="flex min-h-touch cursor-pointer items-center gap-md py-xs">
							<input
								type="checkbox"
								class="h-5 w-5 shrink-0"
								checked={line.checked}
								onchange={() => flow.toggle(line.key)}
							/>
							<span class="min-w-0 flex-1 text-body text-ink">{line.label}</span>
						</label>
					</li>
				{/each}
			</ul>
		{/if}
		<Button variant="primary" onclick={onapply}>Apply on Submit all</Button>
	</div>
</Sheet>
