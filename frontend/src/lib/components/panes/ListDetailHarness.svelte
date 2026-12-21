<script lang="ts">
	/** Test harness for `ListDetail`: a search field and three rows built on DrawerEntry. */
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import ListDetail from './ListDetail.svelte';

	let { onclear, listPane }: { onclear?: () => void; listPane?: 'narrow' | 'fill' } = $props();

	const rows = [
		{ id: 'drill', name: 'Drill' },
		{ id: 'saw', name: 'Saw' },
		{ id: 'kettle', name: 'Kettle' },
	];
	let openId = $state<string | null>(null);
</script>

<ListDetail
	ids={rows.map((r) => r.id)}
	bind:openId
	key="q=x"
	hrefFor={(id) => `/items/${id}`}
	{onclear}
	{listPane}
>
	{#snippet list({ onopen, openId })}
		<div role="search"><input aria-label="Search the catalogue" /></div>
		<ul>
			{#each rows as row (row.id)}
				<DrawerEntry
					name={row.name}
					href={onopen ? undefined : `/items/${row.id}`}
					onclick={onopen ? () => onopen(row.id) : undefined}
					selected={openId === row.id}
				/>
			{/each}
		</ul>
	{/snippet}
	{#snippet detail(id)}
		<p data-testid="detail">Detail of {id}</p>
	{/snippet}
</ListDetail>
