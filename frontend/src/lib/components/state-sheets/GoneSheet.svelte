<script lang="ts">
	import type { GoneInput } from '$lib/api/items';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { GONE_REASONS, goneInput, parsePrice } from '$lib/utils/goneForm';
	import { localDate } from '$lib/utils/itemState';
	import type { GoneReason } from '$lib/types';
	import { insideLine, insideOf, UNSURE_LINE } from './inside.svelte';

	/**
	 * The Gone sheet (spec #40, Gone sheet): Reason (Sold / Given away / Thrown away / Lost,
	 * required), the date (today, editable); Sold: buyer and price; Given away: recipient; a note
	 * for every reason; Mark gone. On a lent item a line says the loan ends. Standalone like the
	 * Lend sheet: it knows the item by `itemName` and who has it (`lentTo`), and hands the request
	 * to `ongone`, which makes the change (the item page through its workflow, bulk actions per
	 * item). `ongone` resolves true when it was made: the sheet closes then, else stays open. A
	 * container item's sheet warns that what is inside stays there and is not marked Gone (#213 M14).
	 */
	interface Props {
		open: boolean;
		/** The item's name, shown under the title. */
		itemName: string;
		/** The items to mark, to warn about what is inside them. */
		ids?: string[];
		/** Who has the item now, if it is lent: the sheet says the loan ends. */
		lentTo?: string | null;
		/** Mark it gone; resolves true when it succeeded. */
		ongone: (input: GoneInput) => Promise<boolean>;
		/** The change is being written (button loading). */
		busy?: boolean;
		/** Ask Sold for a price: false for a bulk Gone, where one price for many items makes no sense. */
		withPrice?: boolean;
	}

	let {
		open = $bindable(),
		itemName,
		ids = [],
		lentTo = null,
		ongone,
		busy = false,
		withPrice = true,
	}: Props = $props();

	const inside = insideOf(
		() => open,
		() => ids
	);

	let reason = $state<GoneReason | null>(null);
	let date = $state('');
	let buyer = $state('');
	let price = $state('');
	let recipient = $state('');
	let note = $state('');
	let failed = $state(false);
	let wasOpen = false;

	const input = $derived(goneInput({ reason, date, buyer, price, recipient, note }));
	const badPrice = $derived(withPrice && reason === 'Sold' && Number.isNaN(parsePrice(price)));

	// A fresh form each time the sheet opens.
	$effect(() => {
		if (open && !wasOpen) {
			reason = null;
			date = localDate();
			buyer = price = recipient = note = '';
			failed = false;
		}
		wasOpen = open;
	});

	async function submit(): Promise<void> {
		if (!input || busy) return;
		failed = false;
		if (await ongone(input)) open = false;
		else failed = true;
	}
</script>

<Sheet bind:open title="Gone">
	<form
		class="space-y-lg"
		onsubmit={(e) => {
			e.preventDefault();
			void submit();
		}}
	>
		<p class="text-label text-ink-faded">{itemName}</p>

		<fieldset class="space-y-xs">
			<legend class="mb-xs text-label font-bold">Reason</legend>
			<div class="flex flex-wrap gap-sm">
				{#each GONE_REASONS as option (option)}
					<Chip selected={reason === option} onclick={() => (reason = option)}>{option}</Chip>
				{/each}
			</div>
		</fieldset>

		<div class="space-y-xs">
			<label for="gone-date" class="block text-label font-bold">Date</label>
			<input id="gone-date" class="input" type="date" bind:value={date} />
		</div>

		{#if reason === 'Sold'}
			<div class={withPrice ? 'grid grid-cols-2 gap-md' : ''}>
				<div class="space-y-xs">
					<label for="gone-buyer" class="block text-label font-bold">Buyer</label>
					<input
						id="gone-buyer"
						class="input"
						type="text"
						autocomplete="off"
						placeholder="Optional"
						bind:value={buyer}
					/>
				</div>
				{#if withPrice}
					<div class="space-y-xs">
						<label for="gone-price" class="block text-label font-bold">Price</label>
						<input
							id="gone-price"
							class="input"
							type="text"
							inputmode="decimal"
							autocomplete="off"
							placeholder="Optional"
							aria-invalid={badPrice}
							aria-describedby={badPrice ? 'gone-price-error' : undefined}
							bind:value={price}
						/>
					</div>
				{/if}
			</div>
			{#if badPrice}
				<p id="gone-price-error" class="text-label text-late-red">
					The price is a number, like 40 or 12,50.
				</p>
			{/if}
		{:else if reason === 'Given away'}
			<div class="space-y-xs">
				<label for="gone-recipient" class="block text-label font-bold">Given to</label>
				<input
					id="gone-recipient"
					class="input"
					type="text"
					autocomplete="off"
					placeholder="Optional"
					bind:value={recipient}
				/>
			</div>
		{/if}

		{#if reason}
			<div class="space-y-xs">
				<label for="gone-note" class="block text-label font-bold">Note</label>
				<input
					id="gone-note"
					class="input"
					type="text"
					autocomplete="off"
					placeholder="Optional"
					bind:value={note}
				/>
			</div>
		{/if}

		{#if lentTo}
			<p class="text-label text-ink-faded">This ends the loan to {lentTo}.</p>
		{/if}

		{#if inside.count}
			<p class="text-label text-late-red" role="status">
				{insideLine(inside.count, ids.length === 1 ? 'it' : 'these items')}
				{inside.count === 1 ? 'It stays' : 'They stay'} inside and
				{inside.count === 1 ? 'is' : 'are'} not marked Gone.
			</p>
		{/if}
		{#if inside.unsure}
			<p class="text-label text-ink-faded" role="status">{UNSURE_LINE}</p>
		{/if}

		{#if failed}
			<p class="text-label text-late-red" role="alert">Could not mark it gone. Try again.</p>
		{/if}

		<Button full type="submit" disabled={!input} loading={busy}>Mark gone</Button>
	</form>
</Sheet>
