<script lang="ts">
	// PROTOTYPE placeholder for screens other tickets design (Add, Cleanup, Lent out, …).
	import { page } from '$app/state';
	const names: Record<string, string> = {
		add: 'Add (quick-add)',
		cleanup: 'Cleanup',
		lent: 'Lent out',
		gone: 'Gone',
		print: 'Print tags (unused-tag batches, printer settings)',
		locations: 'Locations',
	};
	const name = $derived(names[page.params.stub ?? ''] ?? page.params.stub);
</script>

<div class="rounded-2xl border border-dashed border-neutral-700 p-10 text-center text-neutral-400">
	<p class="text-h3 text-neutral-200">{name}</p>
	<p class="mt-2 text-body-sm">Placeholder. This screen is designed in its own ticket; here it only shows where it sits.</p>
</div>
