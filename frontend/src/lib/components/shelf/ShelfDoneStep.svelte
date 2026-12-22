<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { CircleCheck, House, Layers, MapPin } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { scanAnotherShelf } from '$lib/shelf/navigate';
	import { doneWords, locationName } from '$lib/shelf/done';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';

	/**
	 * Done (spec #46, #171): a check mark, "Added n items to path · k tagged", "Updated m you
	 * already had" when any, the names (each opens its item page), then Scan another shelf (same
	 * location, empty grid), Open the location and Home. The session was cleared on the way here,
	 * so a reload (nothing left to show) goes Home.
	 */
	const done = $derived(shelfSubmit.done);
	const words = $derived(done ? doneWords(done) : { heading: '', detail: null });

	onMount(() => {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		if (!shelfSubmit.done) void goto(resolveNavHref('/'), { replaceState: true });
	});

	function go(href: string): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(href));
	}
</script>

{#if done}
	<div class="flex flex-col items-center space-y-lg py-lg text-center font-interface text-ink">
		<CircleCheck size={56} class="text-brass-ink" aria-hidden="true" />
		<div class="space-y-xs">
			<h2 class="text-card-name">{words.heading}</h2>
			{#if words.detail}
				<p class="text-body text-ink-faded">{words.detail}</p>
			{/if}
		</div>
		<ul class="flex flex-wrap justify-center gap-x-md gap-y-xs text-body" aria-label="Items">
			{#each [...done.added, ...done.updated] as item (item.id)}
				<li>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
					<a
						href={resolveNavHref(`/items/${item.id}`)}
						class="rounded-tag text-brass-ink underline {FOCUS_RING}">{item.name}</a
					>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
		<div class="flex w-full flex-col gap-sm">
			<Button variant="primary" full onclick={() => void scanAnotherShelf(done.location.id)}>
				<Layers size={18} aria-hidden="true" />Scan another shelf
			</Button>
			<Button variant="line" full onclick={() => go(`/locations/${done.location.id}`)}>
				<MapPin size={18} aria-hidden="true" />Open {locationName(done.location.path)}
			</Button>
			<Button variant="text" full onclick={() => go('/')}>
				<House size={16} aria-hidden="true" />Home
			</Button>
		</div>
	</div>
{/if}
