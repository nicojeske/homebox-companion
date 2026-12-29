<script lang="ts">
	import { search } from '$lib/api/search';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { SearchHit } from '$lib/types';
	import { createLogger } from '$lib/utils/logger';

	/**
	 * The items a typed query finds, under the Destination picker's locations (#213 M14): each can
	 * take things inside it. Gone ones are left out (nothing goes into them).
	 */
	interface Props {
		query: string;
		onpick: (item: SearchHit) => void;
	}

	let { query, onpick }: Props = $props();

	const log = createLogger({ prefix: 'ContainerResults' });
	const SHOWN = 6;
	const DEBOUNCE_MS = 200;

	let found = $state.raw<{ query: string; items: SearchHit[] } | null>(null);
	const items = $derived(found?.query === query.trim() ? found.items : []);

	$effect(() => {
		const q = query.trim();
		if (!q) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const { hits } = await search.query({ q, limit: SHOWN * 2 }, controller.signal);
				const usable = hits.filter((hit) => hit.state.status !== 'gone').slice(0, SHOWN);
				if (!controller.signal.aborted) found = { query: q, items: usable };
			} catch (err) {
				log.debug('Items did not load:', err);
			}
		}, DEBOUNCE_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});
</script>

{#if items.length > 0}
	<div class="space-y-xs">
		<span class="block text-label font-bold" aria-hidden="true">Inside an item</span>
		<ul
			aria-label="Inside an item"
			class="divide-y divide-card-edge rounded-control border border-card-edge"
		>
			{#each items as item (item.id)}
				<li>
					<button
						type="button"
						class="flex min-h-touch w-full flex-col justify-center px-md py-sm text-left hover:bg-oak-raised {FOCUS_RING}"
						onclick={() => onpick(item)}
					>
						<span class="block w-full truncate text-body font-bold">Inside {item.name}</span>
						{#if item.path.length > 0}
							<span class="block w-full truncate text-label text-ink-faded"
								>{item.path.map((s) => s.name).join(' › ')}</span
							>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	</div>
{/if}
