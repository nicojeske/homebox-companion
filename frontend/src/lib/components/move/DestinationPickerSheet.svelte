<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import BorrowerField from '$lib/components/state-sheets/BorrowerField.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { lendInput } from '$lib/services/destinationWriter';
	import type { MoveDestination, SetDestination } from '$lib/move/destinationText';
	import { GONE_REASONS } from '$lib/utils/goneForm';
	import type { SearchHit } from '$lib/types';
	import ContainerResults from './ContainerResults.svelte';

	/**
	 * The sheet that changes the Move task's Destination, three tabs around one body: Location
	 * (the location picker: type-ahead, + New location; it registers its own scan task while open,
	 * so a location scan in the sheet picks too; typing also finds items, to file things inside one),
	 * Lend to (Borrower with past Borrowers as chips,
	 * optional Due back, Lent since today, Set) and Gone (four reason buttons, dated today; buyer,
	 * price and note are added on the item page later).
	 */
	interface Props {
		open: boolean;
		/** The current Destination's location, shown as "here". */
		currentId: string | null;
		/** The current Destination: the sheet opens on its tab. */
		destination?: MoveDestination | null;
		onpick: (locationId: string) => Promise<boolean>;
		/** Make Lend to, Gone or an item the Destination; resolves true when it was set. */
		onset: (destination: SetDestination) => Promise<boolean>;
	}

	let { open = $bindable(), currentId, destination = null, onpick, onset }: Props = $props();

	type Tab = 'location' | 'lend' | 'gone';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'location', label: 'Location' },
		{ id: 'lend', label: 'Lend to' },
		{ id: 'gone', label: 'Gone' },
	];

	let tab = $state<Tab>('location');
	let borrower = $state('');
	let dueBack = $state('');
	let wasOpen = false;

	// Open on the current Destination's tab, with its Borrower filled in.
	$effect(() => {
		if (open && !wasOpen) {
			tab = destination?.kind ?? 'location';
			borrower = destination?.kind === 'lend' ? destination.borrower : '';
			dueBack = destination?.kind === 'lend' ? (destination.dueBack ?? '') : '';
		}
		wasOpen = open;
	});

	async function setContainer({ id, name, path }: SearchHit): Promise<void> {
		const inside = path.map((segment) => segment.name);
		if (await onset({ kind: 'location', container: true, id, name, path: inside })) open = false;
	}

	async function setLend(): Promise<void> {
		const name = borrower.trim();
		if (!name) return;
		if (await onset({ kind: 'lend', ...lendInput({ borrower: name, dueBack }) })) open = false;
	}

	async function setGone(reason: (typeof GONE_REASONS)[number]): Promise<void> {
		if (await onset({ kind: 'gone', reason })) open = false;
	}
</script>

{#snippet tabs()}
	<div role="tablist" aria-label="Destination" class="flex gap-sm">
		{#each TABS as t (t.id)}
			<button
				type="button"
				role="tab"
				aria-selected={tab === t.id}
				class="min-h-touch flex-1 rounded-control border px-md font-interface text-label font-bold {tab ===
				t.id
					? 'border-brass-fill bg-brass-wash text-ink'
					: 'border-card-edge bg-oak-raised text-ink-faded'}"
				onclick={() => (tab = t.id)}>{t.label}</button
			>
		{/each}
	</div>
{/snippet}

{#snippet lendForm()}
	<form
		class="space-y-lg"
		onsubmit={(e) => {
			e.preventDefault();
			void setLend();
		}}
	>
		<BorrowerField bind:value={borrower} active={open} id="destination-borrower" />
		<div class="space-y-xs">
			<label for="destination-due" class="block text-label font-bold">Due back</label>
			<input id="destination-due" class="input" type="date" bind:value={dueBack} />
			<p class="text-label text-ink-faded">Lent since today. Items keep their place.</p>
		</div>
		<Button full type="submit" disabled={!borrower.trim()}>Set</Button>
	</form>
{/snippet}

{#snippet goneForm()}
	<div class="space-y-xs">
		<span class="block text-label font-bold">Reason</span>
		<div class="flex flex-wrap gap-sm">
			{#each GONE_REASONS as reason (reason)}
				<Chip onclick={() => void setGone(reason)}>{reason}</Chip>
			{/each}
		</div>
		<p class="text-label text-ink-faded">
			Dated today. Buyer, price and a note can be added on the item page later.
		</p>
	</div>
{/snippet}

{#snippet matches(query: string)}
	<ContainerResults {query} onpick={(item) => void setContainer(item)} />
{/snippet}

<LocationPickerSheet
	bind:open
	itemName=""
	{currentId}
	herePickable
	title="Scanned items go to"
	fieldLabel="Location"
	taskLabel="Choosing a destination"
	{onpick}
	{tabs}
	{matches}
	alternate={tab === 'lend' ? lendForm : tab === 'gone' ? goneForm : undefined}
/>
