<script lang="ts">
	/**
	 * The N-way merge flow's sheet (spec #45; DESIGN.md Index card sheet): Pick (search and tick two
	 * or more), Survivor (which one stays, with its item count, and the final name, "+ Add another"
	 * back to picking) and Summary (what moves, what is deleted, that it cannot be undone). Draws any
	 * `MergeFlow`: Tags and locations, each with their own flow.
	 */
	import { Plus } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import type { MergeFlow } from '$lib/workflows/mergeFlow.svelte';
	import { itemCountText } from '$lib/cleanup/groups';

	let { flow }: { flow: MergeFlow } = $props();

	const rule = 'border-b border-ruled-line last:border-b-0';
</script>

<Sheet bind:open={flow.open} title={flow.title} onclose={() => flow.close()}>
	<div class="space-y-lg">
		{#if flow.step === 'pick'}
			<p class="text-body text-ink-faded">
				Pick two or more {flow.noun}s to merge into one.
			</p>
			<input
				type="search"
				aria-label="Search {flow.noun}s"
				placeholder="Search {flow.noun}s"
				class="min-h-touch w-full rounded-control border border-card-edge bg-oak-raised px-md text-body text-ink"
				bind:value={flow.query}
			/>
			<ul class="flex max-h-72 flex-col overflow-y-auto" aria-label="{flow.noun}s">
				{#each flow.visible as candidate (candidate.id)}
					{@const why = flow.refusal(candidate.id)}
					<li class={rule}>
						<label class="flex min-h-touch cursor-pointer items-center gap-md py-xs">
							<input
								type="checkbox"
								class="h-5 w-5 shrink-0 accent-brass-fill"
								checked={flow.pickedIds.includes(candidate.id)}
								disabled={why !== null}
								onchange={() => flow.toggle(candidate.id)}
							/>
							<span class="min-w-0 flex-1">
								<span class="font-typed block truncate text-body text-ink">{candidate.name}</span>
								{#if candidate.detail}<span class="block truncate text-label text-ink-faded"
										>{candidate.detail}</span
									>{/if}
								{#if why}<span class="block text-label text-ink-faded">{why}</span>{/if}
							</span>
						</label>
					</li>
				{:else}
					<li class="py-sm text-label text-ink-faded">
						{flow.loading ? 'Reading…' : `No ${flow.noun}s match.`}
					</li>
				{/each}
			</ul>
		{:else if flow.step === 'survivor'}
			<fieldset class="space-y-sm">
				<legend class="text-body font-bold text-ink">Which {flow.noun} stays?</legend>
				<ul class="flex flex-col">
					{#each flow.picked as candidate (candidate.id)}
						<li class={rule}>
							<label class="flex min-h-touch cursor-pointer items-center gap-md py-xs">
								<input
									type="radio"
									name="merge-survivor"
									class="h-5 w-5 shrink-0 accent-brass-fill"
									checked={flow.survivorId === candidate.id}
									onchange={() => flow.chooseSurvivor(candidate.id)}
								/>
								<span class="min-w-0 flex-1">
									<span class="font-typed block truncate text-body text-ink">{candidate.name}</span>
									{#if candidate.detail}<span class="block truncate text-label text-ink-faded"
											>{candidate.detail}</span
										>{/if}
								</span>
								<span class="text-label text-ink-faded"
									>{itemCountText(flow.counts[candidate.id] ?? 0)}</span
								>
							</label>
						</li>
					{/each}
				</ul>
			</fieldset>
			<button
				type="button"
				class="flex min-h-touch items-center gap-sm text-body font-bold text-brass-ink"
				onclick={() => flow.addAnother()}
			>
				<Plus size={18} />Add another
			</button>
			<label class="flex flex-col gap-xs">
				<span class="text-label text-ink-faded">Final name</span>
				<input
					class="font-typed min-h-touch w-full rounded-control border border-card-edge bg-oak-raised px-md text-body text-ink"
					value={flow.finalName}
					oninput={(e) => flow.setFinalName(e.currentTarget.value)}
				/>
			</label>
		{:else}
			<p class="text-body font-bold text-ink">
				Merge into {flow.plan.finalName}
			</p>
			<p class="text-body text-ink-faded">{flow.summary}</p>
		{/if}

		{#if flow.error}
			<p role="alert" class="text-label text-late-red">{flow.error}</p>
		{/if}

		<div class="flex flex-col gap-md">
			{#if flow.step === 'summary'}
				<Button full onclick={() => flow.run()}>Merge {flow.pickedIds.length} {flow.noun}s</Button>
			{:else}
				<Button
					full
					disabled={!flow.canContinue}
					loading={flow.loading}
					onclick={() => void flow.next()}
				>
					Continue
				</Button>
			{/if}
			{#if flow.step !== 'pick'}
				<Button full variant="text" onclick={() => flow.back()}>Back</Button>
			{/if}
			<Button full variant="text" onclick={() => flow.close()}>Cancel</Button>
		</div>
	</div>
</Sheet>
