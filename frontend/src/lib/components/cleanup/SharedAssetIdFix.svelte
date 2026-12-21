<script lang="ts">
	/**
	 * The carrier view of a Shared asset ID (spec #45): "3 things hold 001-044, but only one carries
	 * the printed tag." Each holder shows its photo, name, place and a Gone stamp where it applies,
	 * with Tag is on this one; below, On none of them. Both clear the other holders' asset IDs
	 * (items and locations alike) with an Undo toast (`lib/services/sharedAssetId.ts`). Used by the
	 * group pane of Cleanup and One at a time; `onchanged` tells the host to read its list again.
	 */
	import { MapPin } from 'lucide-svelte';
	import type { ProblemGroup } from '$lib/api/cleanup';
	import Button from '$lib/components/Button.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { sharedAssetIdFixer } from '$lib/services/sharedAssetId';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';

	interface Props {
		group: ProblemGroup;
		onchanged?: () => void | Promise<void>;
	}

	let { group, onchanged }: Props = $props();

	let busy = $state(false);

	async function fix(carrier: { id: string; name: string } | null): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			await sharedAssetIdFixer.fix(group.id, carrier);
			await onchanged?.();
		} catch (err) {
			showToast(`Could not fix ${group.id}: ${errorMessage(err, 'try again')}`, 'error');
		} finally {
			busy = false;
		}
	}
</script>

<div class="flex flex-col gap-md" data-testid="shared-asset-id-fix">
	<p class="font-interface text-section-tab text-ink">
		<strong>{group.members.length} things hold {group.id}</strong>, but only one carries the printed
		tag.
	</p>
	<DrawerList ariaLabel="Things holding {group.id}">
		{#each group.members as holder (holder.itemId)}
			{#snippet carrier()}
				<Button
					variant="line"
					size="sm"
					disabled={busy}
					onclick={() => void fix({ id: holder.itemId, name: holder.name })}
					>Tag is on this one</Button
				>
			{/snippet}
			<DrawerEntry
				name={holder.name}
				sub={holder.path.join(' › ')}
				subFromLeft
				callNumber={group.id}
				photo={holder.isLocation ? undefined : thumbnailUrl(holder.itemId, holder.imageId)}
				photoIcon={holder.isLocation ? MapPin : undefined}
				stamp={holder.gone ? { status: 'withdrawn', label: 'Gone' } : null}
				struck={holder.gone}
				href={resolveNavHref(
					`/${holder.isLocation ? 'locations' : 'items'}/${encodeURIComponent(holder.itemId)}`
				)}
				action={carrier}
			/>
		{/each}
	</DrawerList>
	<div>
		<Button variant="text" size="sm" disabled={busy} onclick={() => void fix(null)}
			>On none of them</Button
		>
	</div>
</div>
