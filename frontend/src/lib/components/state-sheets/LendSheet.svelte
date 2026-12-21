<script lang="ts">
	import type { LendInput } from '$lib/api/items';
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import BorrowerField from './BorrowerField.svelte';
	import { lendInput, lentSinceFor } from '$lib/utils/lendForm';
	import { localDate } from '$lib/utils/itemState';

	/**
	 * The Lend sheet (spec #40, Lend sheet): Borrower (required, with suggestions from the shared
	 * Borrower list, × removes a suggestion), Lent since (today), Due back (optional) and Lend.
	 * Standalone: it knows the item only by `name` and its current `loan`, and hands the request
	 * to `onlend`, which makes the change (the item page calls the state service through its
	 * workflow; bulk actions call it per item). Prefilled and titled "Edit loan" when `loan` is set.
	 * `onlend` resolves true when the loan was made: the sheet closes then. Otherwise it stays open
	 * and says why: the reason `onlend` resolved with (the server's words), else in plain words.
	 */
	interface Props {
		open: boolean;
		/** The item's name, shown under the title. */
		itemName: string;
		/** The loan being edited; `null` for a new one. */
		loan?: { lentTo: string; lentSince?: string | null; dueBack?: string | null } | null;
		/** Make the loan; resolves true when it succeeded, else false or the reason to show. */
		onlend: (input: LendInput) => Promise<boolean | string>;
		/** The change is being written (button loading). */
		busy?: boolean;
		/** The item is gone: lending brings it back, and the sheet says so. */
		gone?: boolean;
	}

	let {
		open = $bindable(),
		itemName,
		loan = null,
		onlend,
		busy = false,
		gone = false,
	}: Props = $props();

	const today = localDate();
	let borrower = $state('');
	let lentSince = $state('');
	let sinceTouched = $state(false);
	let dueBack = $state('');
	/** Why the last Lend was not made; null while there is nothing to say. */
	let failed = $state<string | null>(null);
	let wasOpen = false;

	const original = $derived(
		loan ? { borrower: loan.lentTo, lentSince: loan.lentSince ?? '' } : null
	);
	const input = $derived(lendInput({ borrower, lentSince, dueBack }));

	// Prefill when the sheet opens.
	$effect(() => {
		if (open && !wasOpen) {
			borrower = loan?.lentTo ?? '';
			lentSince = loan?.lentSince || today;
			sinceTouched = false;
			dueBack = loan?.dueBack ?? '';
			failed = null;
		}
		wasOpen = open;
	});

	// A new borrower starts a new loan today, unless the date was set by hand.
	$effect(() => {
		if (open && !sinceTouched) lentSince = lentSinceFor(borrower, original, today);
	});

	async function submit(): Promise<void> {
		if (!input || busy) return;
		failed = null;
		const outcome = await onlend(input);
		if (outcome === true) open = false;
		else failed = outcome || 'Could not lend it. Try again.';
	}
</script>

<Sheet bind:open title={loan ? 'Edit loan' : 'Lend'}>
	<form
		class="space-y-lg"
		onsubmit={(e) => {
			e.preventDefault();
			void submit();
		}}
	>
		<p class="text-label text-ink-faded">{itemName}</p>

		<BorrowerField bind:value={borrower} active={open} id="lend-borrower" />

		<div class="grid grid-cols-2 gap-md">
			<div class="space-y-xs">
				<label for="lend-since" class="block text-label font-bold">Lent since</label>
				<input
					id="lend-since"
					class="input"
					type="date"
					bind:value={lentSince}
					oninput={() => (sinceTouched = true)}
				/>
			</div>
			<div class="space-y-xs">
				<label for="lend-due" class="block text-label font-bold">Due back</label>
				<input id="lend-due" class="input" type="date" bind:value={dueBack} />
			</div>
		</div>

		{#if gone}
			<p class="text-label text-ink-faded">This brings it back from gone.</p>
		{/if}

		{#if failed}
			<p class="text-label text-late-red" role="alert">{failed}</p>
		{/if}

		<Button full type="submit" disabled={!input} loading={busy}>Lend</Button>
	</form>
</Sheet>
