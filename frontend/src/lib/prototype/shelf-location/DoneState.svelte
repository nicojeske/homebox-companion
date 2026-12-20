<script lang="ts">
	// PROTOTYPE: the decided short done state with "Scan another shelf" (keeps the location).
	import { CircleCheck, Layers, MapPin, House } from 'lucide-svelte';
	import { ps } from './state.svelte';
</script>

{#if ps.done}
	<div class="flex flex-col items-center py-8 text-center">
		<CircleCheck size={56} class="mb-3 text-success-400" />
		<h2 class="text-h3 text-neutral-100">Added {ps.done.n} item{ps.done.n === 1 ? '' : 's'}</h2>
		<p class="mt-1 text-body-sm text-neutral-400">to {ps.path(ps.done.loc)} · {ps.done.tagged} tagged</p>
		<p class="mt-3 max-w-sm text-caption text-neutral-500">{ps.done.names.join(' · ')}</p>
		<div class="mt-6 flex w-full max-w-sm flex-col gap-2">
			<button class="flex items-center justify-center gap-2 rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => ps.scanAnother()}><Layers size={18} /> Scan another shelf</button>
			<button class="flex items-center justify-center gap-2 rounded-xl border border-neutral-700 py-3 text-neutral-200" onclick={() => { ps.screen = 'location'; ps.openLoc(ps.done!.loc); }}><MapPin size={18} /> Open {ps.loc(ps.done.loc)?.name}</button>
			<button class="flex items-center justify-center gap-2 py-2 text-body-sm text-neutral-400"><House size={16} /> Home</button>
		</div>
	</div>
{/if}
