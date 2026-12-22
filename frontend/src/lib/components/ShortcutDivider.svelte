<script lang="ts">
	import { TriangleAlert } from 'lucide-svelte';
	import { FOCUS_RING, type PartIcon } from './partStyles';

	/**
	 * A shortcut divider (DESIGN.md, Components > Shortcut dividers): a card-stock body (one line per
	 * label; at least 44px, 64px from 1024px, 4px corners except the top left) under a small tab at the top left with an icon and a
	 * 12px label. The body names the action (Libre Franklin 700, 14px); typed detail goes below in
	 * Courier Prime. Lay three in a row: `grid grid-cols-3 gap-sm`.
	 */
	interface Props {
		/** Short tab label: "Move", "Shelf", "Print". */
		tab: string;
		icon?: PartIcon;
		/** The action: "Move things". */
		label: string;
		/** Typed detail under the label: "next 001-312". */
		detail?: string;
		/**
		 * Why the detail needs a look ("no tag numbers are left before 999-000"): the detail then
		 * reads as words in Ink with a warning mark, never Late Red.
		 */
		look?: string;
		href?: string;
		onclick?: () => void;
	}

	let { tab, icon: Icon, label, detail, look, href, onclick }: Props = $props();
</script>

<svelte:element
	this={href ? 'a' : 'button'}
	href={href || undefined}
	type={href ? undefined : 'button'}
	{onclick}
	role={href ? 'link' : 'button'}
	class="group flex flex-col rounded-card text-left font-interface text-ink {FOCUS_RING}"
>
	<span
		class="relative z-[1] -mb-px inline-flex h-[23px] items-center gap-[5px] self-start rounded-divider-tab border border-b-0 border-card-edge bg-card-stock px-[9px] text-caption font-bold text-ink-faded"
	>
		{#if Icon}<Icon size={14} />{/if}
		{tab}
	</span>
	<span
		class="flex min-h-touch flex-1 flex-col justify-end gap-hairline whitespace-nowrap rounded-card rounded-tl-none border border-card-edge bg-card-stock px-sm py-[10px] text-section-tab font-bold leading-tight transition-colors group-hover:border-ink-pencil lg:min-h-16 lg:px-md"
	>
		{label}
		{#if detail && look}
			<span class="flex items-center gap-xs whitespace-nowrap text-label text-ink">
				<TriangleAlert size={14} class="shrink-0 text-ink-faded" aria-hidden="true" />{detail}
				<span class="sr-only">(needs a look: {look})</span>
			</span>
		{:else if detail}
			<span class="whitespace-nowrap font-record text-guide-word text-ink-faded">{detail}</span>
		{/if}
	</span>
</svelte:element>
