<script lang="ts">
	/**
	 * A drawer of placeholder entries while its list loads (Search's results, Home's Recently
	 * added): each row the shape of a DrawerEntry, a 42px photo and two lines.
	 */
	import Skeleton from './Skeleton.svelte';

	interface Props {
		/** How many placeholder rows. */
		rows?: number;
		/** What is loading, for screen readers. */
		label: string;
	}

	let { rows = 4, label }: Props = $props();
</script>

<div
	class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline"
	role="status"
	aria-label={label}
>
	{#each Array(rows) as _, i (i)}
		<div class="flex items-center gap-md py-entry-y">
			<Skeleton width="42px" height="42px" rounded="sm" />
			<div class="flex-1 space-y-sm">
				<Skeleton width="60%" height="14px" />
				<Skeleton width="40%" height="12px" />
			</div>
		</div>
	{/each}
</div>
