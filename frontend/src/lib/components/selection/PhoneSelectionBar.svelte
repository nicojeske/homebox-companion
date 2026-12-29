<script lang="ts">
	/**
	 * The phone selection bar (DESIGN.md, Components > Selection): while select mode is on it takes
	 * the place of the bottom tabs. Brass wash, 2px brass top border, at least 56px: × (leave select
	 * mode), the count in Libre Franklin 800 at 16px, then icon-over-label buttons (Move, Lend, Gone,
	 * Print) and ⋯, which opens a sheet with the rest (Delete in Late Red at the foot). Buttons
	 * report `onaction(id)`; the ⋯ sheet closes first. With nothing ticked only × works.
	 */
	import { Ellipsis, X } from 'lucide-svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import {
		actionLabel,
		PHONE_BAR_ACTIONS,
		PHONE_MORE_ACTIONS,
		selectedLabel,
		type BulkActionHandler,
		type BulkActionId,
	} from '$lib/selection/actions';
	import { ACTION_ICONS } from './actionIcons';

	interface Props {
		count: number;
		onaction?: BulkActionHandler;
		/** × : leave select mode. */
		onleave: () => void;
		/** Cleanup lists: "Dismiss · Won't tag this", the first line of the ⋯ sheet. */
		dismissLabel?: string;
	}

	let { count, onaction, onleave, dismissLabel }: Props = $props();

	let more = $state(false);

	function press(id: BulkActionId): void {
		more = false;
		onaction?.(id);
	}

	const BUTTON = `flex min-h-touch min-w-0 flex-1 flex-col items-center justify-center gap-xs rounded-control text-caption text-brass-ink disabled:opacity-40 ${FOCUS_RING}`;
</script>

<div
	role="toolbar"
	aria-label="Selection"
	class="pb-safe fixed inset-x-0 bottom-0 z-50 border-t-2 border-brass-fill bg-brass-wash font-interface"
	style="transform: translateZ(0); -webkit-transform: translateZ(0);"
>
	<div class="mx-auto flex min-h-14 max-w-xl items-center px-xs">
		<button
			type="button"
			class="grid min-h-touch min-w-touch shrink-0 place-items-center rounded-control text-ink {FOCUS_RING}"
			aria-label="Leave select mode"
			onclick={onleave}
		>
			<X size={22} aria-hidden="true" />
		</button>
		<strong class="mx-xs shrink-0 text-button-label text-ink">{selectedLabel(count)}</strong>
		{#each PHONE_BAR_ACTIONS as id (id)}
			{@const Icon = ACTION_ICONS[id]}
			<button type="button" class={BUTTON} disabled={count === 0} onclick={() => press(id)}>
				<Icon size={20} aria-hidden="true" />
				<span>{actionLabel(id, 'phone')}</span>
			</button>
		{/each}
		<button type="button" class={BUTTON} disabled={count === 0} onclick={() => (more = true)}>
			<Ellipsis size={20} aria-hidden="true" />
			<span>More</span>
		</button>
	</div>
</div>

<Sheet bind:open={more} title="{selectedLabel(count)}: more actions">
	<ul class="flex flex-col font-interface">
		{#if dismissLabel}
			{@const Icon = ACTION_ICONS.dismiss}
			<li class="mb-sm border-b border-ruled-line pb-sm">
				<button
					type="button"
					class="flex min-h-touch w-full items-center gap-md rounded-control px-sm text-left text-body font-bold text-ink {FOCUS_RING}"
					onclick={() => press('dismiss')}
				>
					<Icon size={20} aria-hidden="true" />
					{dismissLabel}
				</button>
			</li>
		{/if}
		{#each PHONE_MORE_ACTIONS as id (id)}
			{@const Icon = ACTION_ICONS[id]}
			<li class={id === 'delete' ? 'mt-md border-t border-ruled-line pt-sm' : ''}>
				<button
					type="button"
					class="flex min-h-touch w-full items-center gap-md rounded-control px-sm text-left text-body {id ===
					'delete'
						? 'font-bold text-late-red'
						: 'text-ink'} {FOCUS_RING}"
					onclick={() => press(id)}
				>
					<Icon size={20} aria-hidden="true" />
					{actionLabel(id, 'phone')}
				</button>
			</li>
		{/each}
	</ul>
</Sheet>
