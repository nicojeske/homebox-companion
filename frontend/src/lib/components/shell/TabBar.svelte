<script lang="ts">
	/**
	 * The phone tab bar (DESIGN.md, Bottom tabs): five equal columns on raised oak, the brass scan
	 * disc raised out of the centre column (on touch it opens the camera scan in place). Columns come from `phoneNav()` in
	 * `$lib/navigation/config`; this component only draws them.
	 */
	import { Ellipsis } from 'lucide-svelte';
	import {
		activePhoneSlot,
		resolveNavHref,
		type NavEntry,
		type TabSlot,
	} from '$lib/navigation/config';
	import { cleanupCounts } from '$lib/cleanup/counts.svelte';
	import { capCount } from '$lib/cleanup/kinds';
	import { searchCounts } from '$lib/search/counts.svelte';
	import { shell } from '$lib/stores/shell.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		nav: { tabs: TabSlot[]; more: NavEntry[] };
		path: string;
	}

	let { nav, path }: Props = $props();

	const active = $derived(activePhoneSlot(path, nav));

	const DISC =
		'-mt-[36px] grid h-[62px] w-[62px] shrink-0 place-items-center rounded-round bg-brass-fill text-on-brass shadow-disc-lift transition-transform active:scale-95';

	const TAB =
		'flex min-h-12 w-full flex-col items-center justify-center gap-[3px] rounded-control font-interface text-caption transition-colors';
</script>

<nav
	class="pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-card-edge bg-oak-raised"
	style="view-transition-name: bottom-nav; transform: translateZ(0); -webkit-transform: translateZ(0);"
	aria-label="Main navigation"
>
	<ul class="mx-auto grid h-16 max-w-xl grid-cols-5 items-end px-xs pb-[10px] pt-[6px]">
		{#each nav.tabs as slot, i (i)}
			{@const on = active === i}
			<li class="flex h-12 justify-center">
				{#if slot.kind === 'tab'}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
					<a
						href={resolveNavHref(slot.entry.href)}
						aria-current={on ? 'page' : undefined}
						class="{TAB} {on
							? 'text-brass-ink'
							: 'text-ink-pencil hover:text-ink-faded'} {FOCUS_RING}"
					>
						<span class="relative">
							<slot.entry.icon size={22} aria-hidden="true" />
							{#if slot.entry.id === 'cleanup' && cleanupCounts.total}
								<!-- The count badge (DESIGN.md, Bottom tabs): cream, 3px corners, capped. -->
								<span
									class="absolute -right-md -top-xs min-w-4 rounded-tag bg-ink px-xs text-center font-interface text-caption font-bold leading-snug text-oak"
									data-testid="tab-count"
									>{capCount(cleanupCounts.total)}<span class="sr-only">
										things to look at</span
									></span
								>
							{/if}
						</span>
						<span>{slot.entry.tabLabel}</span>
					</a>
				{:else if slot.kind === 'disc'}
					<!-- Raised 30px above the bar: the column starts 6px below the bar's top edge. -->
					{#if slot.entry.action === 'camera'}
						<button
							type="button"
							onclick={() => cameraScan.open()}
							aria-label={slot.entry.label}
							class="{DISC} {FOCUS_RING}"
						>
							<slot.entry.icon size={28} strokeWidth={2.5} aria-hidden="true" />
						</button>
					{:else}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
						<a
							href={resolveNavHref(slot.entry.href)}
							aria-label={slot.entry.label}
							aria-current={on ? 'page' : undefined}
							class="{DISC} {FOCUS_RING}"
						>
							<slot.entry.icon size={28} strokeWidth={2.5} aria-hidden="true" />
						</a>
					{/if}
				{:else if slot.kind === 'more'}
					<button
						type="button"
						onclick={() => shell.openMore()}
						aria-haspopup="dialog"
						aria-expanded={shell.moreOpen}
						data-more-trigger
						aria-describedby={searchCounts.anyOverdue ? 'more-overdue-note' : undefined}
						class="{TAB} {on || shell.moreOpen
							? 'text-brass-ink'
							: 'text-ink-pencil hover:text-ink-faded'} {FOCUS_RING}"
					>
						<span class="relative">
							<Ellipsis size={22} aria-hidden="true" />
							{#if searchCounts.anyOverdue}
								<!-- The notification dot (DESIGN.md, Bottom tabs): a loan is overdue. -->
								<span
									class="absolute -right-hairline -top-hairline size-badge-dot rounded-round bg-brass-fill"
									aria-hidden="true"
								></span>
							{/if}
						</span>
						<span>More</span>
					</button>
					{#if searchCounts.anyOverdue}
						<span id="more-overdue-note" class="sr-only">A loan is overdue</span>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
</nav>
