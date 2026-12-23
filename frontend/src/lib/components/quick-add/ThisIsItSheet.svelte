<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import type { ThisIsIt } from '$lib/workflows/quickAddThisIsIt.svelte';

	/**
	 * Update this item (spec #42): one checklist of what the draft can give the existing item, each line
	 * ticked when it applies. Update and open writes the ticked lines; Open it only opens the item.
	 * Closing returns to the duplicate sheet, not while the lines are being written.
	 */
	let {
		flow,
		onupdate,
		onjustopen,
	}: { flow: ThisIsIt; onupdate: () => void; onjustopen: () => void } = $props();
</script>

<Sheet open={flow.open} title="Update this item" busy={flow.applying} onclose={() => flow.close()}>
	<div class="flex flex-col gap-md">
		<p class="text-body text-ink">
			Add from your draft to <span class="font-semibold">{flow.target?.name}</span>. Nothing it
			already has is overwritten.
		</p>
		<ul class="flex flex-col">
			{#each flow.lines as line (line.key)}
				<li class="border-b border-ruled-line last:border-b-0">
					<label class="flex min-h-touch cursor-pointer items-center gap-md py-xs">
						<input
							type="checkbox"
							class="h-5 w-5 shrink-0"
							checked={line.checked}
							disabled={flow.applying}
							onchange={() => flow.toggle(line.key)}
						/>
						<span class="min-w-0 flex-1 text-body text-ink">{line.label}</span>
					</label>
				</li>
			{/each}
		</ul>
		{#if flow.error}
			<p role="alert" class="text-label text-late-red">{flow.error}</p>
		{/if}
		<div class="flex flex-wrap gap-sm">
			<Button
				variant="primary"
				onclick={onupdate}
				disabled={!flow.anyTicked}
				loading={flow.applying}>Update and open</Button
			>
			<Button variant="line" onclick={onjustopen} disabled={flow.applying}>Open it</Button>
		</div>
	</div>
</Sheet>
