<script lang="ts">
	import { MapPin } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { RecentLocation } from '$lib/move/history';

	/** The locations things were last moved to, as buttons that set the Destination. */
	interface Props {
		locations: RecentLocation[];
		onpick: (locationId: string) => void;
	}

	let { locations, onpick }: Props = $props();
</script>

{#if locations.length > 0}
	<ul class="flex flex-wrap gap-sm" aria-label="Recent locations">
		{#each locations as location (location.id)}
			<li class="max-w-full">
				<button
					type="button"
					onclick={() => onpick(location.id)}
					class="flex min-h-touch max-w-full items-center gap-sm rounded-control border border-card-edge bg-card-stock px-md py-xs text-left {FOCUS_RING}"
				>
					<MapPin size={16} class="shrink-0 text-brass-ink" aria-hidden="true" />
					<span class="min-w-0">
						<span class="block break-words font-interface text-label font-bold text-ink">
							{location.name}
						</span>
						{#if location.path.length > 0}
							<span class="block break-words font-interface text-caption text-ink-faded">
								{location.path.join(' › ')}
							</span>
						{/if}
					</span>
				</button>
			</li>
		{/each}
	</ul>
{/if}
