<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MORE_FIELDS, type FieldName } from '$lib/workflows/quickAddForm.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import type { FieldsSession } from './fieldsSession';
	import AiStatus from './AiStatus.svelte';
	import LookupCard from './LookupCard.svelte';
	import AssetTagField from './AssetTagField.svelte';
	import LocationField from './LocationField.svelte';
	import PhotosField from './PhotosField.svelte';
	import QuickField from './QuickField.svelte';
	import TagsField from './TagsField.svelte';
	import TellAi from './TellAi.svelte';
	import type { TellResult } from '$lib/workflows/quickAddAi.svelte';

	/**
	 * The fields of Quick-add's form (spec #42; extracted for the shelf scan's card form, #46):
	 * the photo column with the AI status, the Lookup card and the ruled field card with its
	 * More fold. Phone: one column. From 1024px, DESIGN.md's Cabinet panes: photos left, form
	 * right. What differs between hosts is outside: the save bar, banners and sheets (Quick-add's
	 * view), or Done (the card sheet). `footer` renders under the field card.
	 * Tell the AI sits under the AI status once there is a photo; `ontold` hears what it did.
	 */
	let {
		session,
		footer,
		ontold,
	}: {
		session: FieldsSession;
		footer?: Snippet;
		ontold?: (result: TellResult) => void;
	} = $props();

	let more = $state<HTMLDetailsElement>();

	/**
	 * Show the field and put the cursor in it, More opened when it is in there. All at once, so a
	 * phone opens its keyboard for the tap that asked.
	 */
	export function reveal(name: FieldName): void {
		if (MORE_FIELDS.includes(name) && more) more.open = moreOpen = true;
		const box = document.getElementById(`qa-${name}`);
		box?.scrollIntoView?.({ block: 'center' });
		box?.focus({ preventScroll: true });
	}

	const form = $derived(session.form);

	/** Tell the AI is done, asked from its box or by Retry: the toast says it wherever you scrolled. */
	function told(result: TellResult): void {
		const { status, statusText } = session.ai;
		if (result === 'applied') showToast(statusText ?? 'Nothing changed', 'success');
		else if (result === 'nothing') showToast('The AI had nothing to change', 'info');
		else if (result === 'failed')
			showToast((status === 'unavailable' && statusText) || "Couldn't reach the AI", 'error');
		ontold?.(result);
	}

	async function retry(): Promise<void> {
		const result = await session.ai.retry();
		if (result) told(result);
	}

	function notThisProduct(): void {
		// The AI first: it needs the lookup to know which run was about this product.
		session.ai.dropLookupRead();
		session.barcode.reject();
	}

	// A lookup's guess in a hidden field must be seen: the fold opens once for each.
	let moreOpen = $state(false);
	let lookedUp: string[] = [];
	$effect(() => {
		for (const name of MORE_FIELDS) {
			const { source, value } = form.field(name);
			if (source !== 'lookup' || lookedUp.includes(`${name}=${value}`)) continue;
			lookedUp = [...lookedUp, `${name}=${value}`];
			moreOpen = true;
		}
	});

	const NUMERIC: Partial<Record<(typeof MORE_FIELDS)[number], 'numeric' | 'decimal'>> = {
		price: 'decimal',
		barcode: 'numeric',
	};
</script>

<div
	class="grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(320px,440px)_minmax(0,1fr)]"
>
	<div class="flex min-w-0 flex-col gap-sm">
		<PhotosField photos={session.photos} crops={session.crops} />
		<AiStatus ai={session.ai} onretry={() => void retry()} />
		{#if session.photos.items.length > 0}
			<TellAi {session} ontold={told} />
		{/if}
	</div>

	<div class="flex min-w-0 flex-col gap-md">
		{#if form.lookup}
			<LookupCard
				lookup={form.lookup}
				loading={session.barcode.loading}
				onagain={() => void session.barcode.again()}
				onreject={notThisProduct}
			/>
		{/if}
		<div
			class="grid grid-cols-1 rounded-card border border-card-edge bg-card-stock px-lg pb-sm lg:grid-cols-2 lg:gap-x-section"
		>
			<QuickField {form} name="name" grow placeholder="What is it?" wide />
			<LocationField {form} />
			<AssetTagField add={session} />
			<QuickField {form} name="quantity" inputmode="numeric" error={form.fieldError('quantity')} />
			<TagsField {form} />
			<QuickField {form} name="description" multiline wide />
			<details
				bind:this={more}
				bind:open={moreOpen}
				class="group border-b border-ruled-line py-xs lg:col-span-2"
			>
				<summary
					class="flex min-h-touch cursor-pointer list-none items-center text-label font-semibold text-ink-faded"
					>{form.moreSummary}</summary
				>
				<div class="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-section">
					{#each MORE_FIELDS as name (name)}
						<QuickField
							{form}
							{name}
							inputmode={NUMERIC[name]}
							multiline={name === 'notes'}
							wide={name === 'notes'}
							oncommit={name === 'barcode' ? () => void session.barcode.commit() : undefined}
							error={name === 'barcode' ? session.barcode.error : form.fieldError(name)}
						/>
					{/each}
				</div>
			</details>
		</div>
		{@render footer?.()}
	</div>
</div>
