<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import { FOCUS_RING } from './partStyles';

	/**
	 * The head line of a dialog or sheet drawn as an index card (DESIGN.md, Components > Index
	 * card): the title over the 1.5px Card Red Rule, with an optional × at the right. The rule is
	 * inset by the card padding; pass `inset={false}` when the card body already pads it.
	 *
	 * ```svelte
	 * <HeadLine title="Move Item" id={titleId} onclose={close} />
	 * <HeadLine id={titleId} onclose={close}>{#snippet children()}<h3>…</h3>{/snippet}</HeadLine>
	 * ```
	 */
	interface Props {
		/** Plain title, set as a heading. Ignored when `children` draws the head itself. */
		title?: string;
		/** Id of the title heading, for the dialog's aria-labelledby. */
		id?: string;
		level?: 2 | 3;
		/** Shows the × close button. */
		onclose?: () => void;
		/** Inset the rule by the card padding (16px each side, 4px from the top). */
		inset?: boolean;
		class?: string;
		children?: Snippet;
	}

	let {
		title = '',
		id,
		level = 2,
		onclose,
		inset = true,
		class: className = '',
		children,
	}: Props = $props();
</script>

<div
	class="flex min-h-touch shrink-0 items-center justify-between gap-sm border-b-[1.5px] border-red-rule {inset
		? 'mx-lg mt-xs'
		: ''} {className}"
>
	{#if children}
		{@render children()}
	{:else}
		<svelte:element this={`h${level}`} {id} class="font-interface text-section-tab font-bold">
			{title}
		</svelte:element>
	{/if}
	{#if onclose}
		<button
			type="button"
			class="-mr-md flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
			onclick={onclose}
			aria-label="Close"
		>
			<X size={20} />
		</button>
	{/if}
</div>
