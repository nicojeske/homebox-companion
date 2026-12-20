<script lang="ts">
	/**
	 * The phone header: the screen title (Headline) on the left and, on touch only, the BLE
	 * status indicator on the right. The + Add button comes with the Quick-add spec.
	 */
	import BleScannerChip from '$lib/components/BleScannerChip.svelte';

	let { title }: { title: string } = $props();
</script>

<header
	class="fixed inset-x-0 top-0 z-40 border-b border-card-edge bg-oak"
	style="view-transition-name: header;"
>
	<div class="pt-safe">
		<div class="mx-auto flex h-14 max-w-xl items-center gap-sm px-lg">
			<h1 class="min-w-0 flex-1 truncate font-interface text-headline text-ink">{title}</h1>
			<BleScannerChip placement="header" />
		</div>
	</div>
</header>
