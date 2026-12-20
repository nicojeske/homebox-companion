<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A slip (DESIGN.md, Components > Slip): a raised oak block (1px border, 4px corners) holding a
	 * loan or disposal sentence at 16px and its undo action, usually a full-width primary Button
	 * (Returned, Not gone after all). The border takes the status ink: blue when lent, red when
	 * overdue, Card Edge when withdrawn.
	 */
	interface Props {
		status: 'lent' | 'overdue' | 'withdrawn';
		/** The sentence. */
		children: Snippet;
		/** The undo action. */
		action?: Snippet;
	}

	let { status, children, action }: Props = $props();

	const BORDER = {
		lent: 'border-due-blue',
		overdue: 'border-late-red',
		withdrawn: 'border-card-edge',
	};
</script>

<div
	class="flex flex-col gap-md rounded-card border bg-oak-raised p-gutter font-interface text-ink {BORDER[
		status
	]}"
>
	<p class="text-[16px] leading-[1.45]">{@render children()}</p>
	{@render action?.()}
</div>
