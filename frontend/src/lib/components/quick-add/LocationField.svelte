<script lang="ts">
	import { ChevronRight, MapPin } from 'lucide-svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { FIELD_LABEL, FIELD_LINE, FOCUS_RING } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import type { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
	import SourceChip from './SourceChip.svelte';

	/**
	 * The required Location line (spec #42): the full path and its source chip; tap opens the
	 * location picker sheet. On touch the row also says a location tag can be scanned (the sheet
	 * holds the scans as the "Adding" task while it is open).
	 */
	let { form }: { form: QuickAddForm } = $props();

	let open = $state(false);
	const location = $derived(form.location);

	async function pick(id: string): Promise<boolean> {
		const path = locationStore.pathOf(id);
		if (path === undefined) return false;
		form.setLocation({ id, path }, null);
		return true;
	}
</script>

<div
	class="{FIELD_LINE} min-h-touch content-start items-start border-b border-ruled-line py-xs lg:col-span-2"
>
	<span class={FIELD_LABEL}>Location</span>
	<div class="flex min-w-0 flex-col">
		<button
			type="button"
			class="flex min-h-touch w-full min-w-0 items-center gap-sm rounded-tag text-left {FOCUS_RING}"
			aria-label={location ? `Location: ${location.path}` : 'Choose a location'}
			onclick={() => (open = true)}
		>
			<MapPin size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
			{#if location}
				<span
					class="flex min-w-0 flex-1 flex-col items-start gap-xs lg:flex-row lg:items-center lg:gap-sm"
				>
					<span class="w-full min-w-0 truncate font-record text-typed-entry text-ink lg:flex-1"
						>{location.path}</span
					>
					{#if location.source}<SourceChip source={location.source} />{/if}
				</span>
			{:else}
				<span class="flex-1 text-label text-ink-pencil">Choose a location</span>
			{/if}
			<ChevronRight size={16} class="shrink-0 text-ink-pencil" aria-hidden="true" />
		</button>
		{#if device.isTouch}
			<p class="pb-xs text-caption text-ink-faded">or scan a location tag</p>
		{/if}
	</div>
</div>

<LocationPickerSheet
	bind:open
	itemName=""
	currentId={location?.id ?? null}
	herePickable
	onpick={pick}
	title="Location"
	fieldLabel="Put it in"
	taskLabel="Adding"
/>
