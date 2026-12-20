<script lang="ts">
	/**
	 * The phone's More sheet: a bottom sheet of card stock listing the More entries from
	 * `phoneNav()` (Move things and Scan a shelf on touch, Chat, Settings). Esc, the scrim, the
	 * close button or picking an entry closes it; focus returns to the More tab.
	 */
	import { tick } from 'svelte';
	import { X } from 'lucide-svelte';
	import { afterNavigate } from '$app/navigation';
	import {
		handleDisabledNavClick,
		matchesRoute,
		resolveNavHref,
		type NavEntry,
	} from '$lib/navigation/config';
	import { shell } from '$lib/stores/shell.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		entries: NavEntry[];
		path: string;
	}

	let { entries, path }: Props = $props();

	let sheet = $state<HTMLDivElement | null>(null);

	afterNavigate(() => shell.closeMore());

	// Move focus into the sheet when it opens, and back to the More tab when it closes.
	let wasOpen = false;
	$effect(() => {
		const open = shell.moreOpen;
		if (open && !wasOpen) {
			tick().then(() => sheet?.querySelector<HTMLElement>('a, button')?.focus());
		} else if (!open && wasOpen) {
			document.querySelector<HTMLElement>('[data-more-trigger]')?.focus();
		}
		wasOpen = open;
	});

	function handleKeydown(e: KeyboardEvent) {
		if (shell.moreOpen && e.key === 'Escape') {
			e.preventDefault();
			shell.closeMore();
		}
	}

	const ROW =
		'flex min-h-12 w-full items-center gap-md px-xs text-left font-interface text-body transition-colors';
</script>

<svelte:window onkeydown={handleKeydown} />

{#if shell.moreOpen}
	<div class="fixed inset-0 z-modal">
		<button
			type="button"
			class="scrim-in absolute inset-0 h-full w-full cursor-default bg-oak/75"
			aria-label="Close More"
			tabindex="-1"
			onclick={() => shell.closeMore()}
		></button>
		<div
			bind:this={sheet}
			role="dialog"
			aria-modal="true"
			aria-labelledby="more-sheet-title"
			class="sheet-in pb-safe absolute inset-x-0 bottom-0 mx-auto max-w-xl rounded-section-tab border border-b-0 border-card-edge bg-card-stock text-ink shadow-toast-lift"
		>
			<div
				class="mx-lg mt-xs flex min-h-touch items-center justify-between gap-sm border-b-[1.5px] border-red-rule"
			>
				<h2 id="more-sheet-title" class="font-interface text-section-tab">More</h2>
				<button
					type="button"
					class="-mr-md flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-ink {FOCUS_RING}"
					onclick={() => shell.closeMore()}
					aria-label="Close"
				>
					<X size={20} />
				</button>
			</div>
			<ul class="px-md pb-md pt-xs">
				{#each entries as entry (entry.id)}
					{@const current = matchesRoute(entry.activeRoutes, path)}
					<li class="border-b border-ruled-line last:border-b-0">
						{#if entry.disabled}
							<button
								type="button"
								aria-disabled="true"
								title={entry.disabledTooltip}
								onclick={() => handleDisabledNavClick(entry)}
								class="{ROW} cursor-not-allowed text-ink-pencil {FOCUS_RING}"
							>
								<entry.icon size={20} aria-hidden="true" />
								<span class="flex-1">{entry.label}</span>
								<span class="text-caption">Off in demo</span>
							</button>
						{:else}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
							<a
								href={resolveNavHref(entry.href)}
								aria-current={current ? 'page' : undefined}
								onclick={() => shell.closeMore()}
								class="{ROW} rounded-control {current
									? 'bg-brass-wash font-bold'
									: 'hover:bg-tab-ledge/40'} {FOCUS_RING}"
							>
								<entry.icon size={20} class="text-ink-faded" aria-hidden="true" />
								<span class="flex-1">{entry.label}</span>
							</a>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	</div>
{/if}

<style>
	/* Short ease-out only (DESIGN.md Motion); none under reduced motion. */
	.scrim-in {
		animation: scrim-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	.sheet-in {
		animation: sheet-in 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	@keyframes scrim-in {
		from {
			opacity: 0;
		}
	}
	@keyframes sheet-in {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.scrim-in,
		.sheet-in {
			animation: none;
		}
	}
</style>
