<script lang="ts">
	/**
	 * The desktop sidebar (DESIGN.md, Desk layout): 252px of raised oak down the left edge with the
	 * brand line, Home, then the groups under small divider tabs. Sections come from `sidebarNav()`
	 * in `$lib/navigation/config`, which already drops empty groups; this component only draws them.
	 * The foot sits at the bottom: the printer status line, then the foot section (Settings).
	 */
	import { resolve } from '$app/paths';
	import {
		handleDisabledNavClick,
		matchesRoute,
		resolveNavHref,
		type NavEntry,
		type SidebarSection,
	} from '$lib/navigation/config';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { TriangleAlert } from 'lucide-svelte';
	import NavCount from './NavCount.svelte';
	import PrinterStatus from './PrinterStatus.svelte';

	interface Props {
		sections: SidebarSection[];
		path: string;
	}

	let { sections, path }: Props = $props();

	const body = $derived(sections.filter((s) => s.group !== 'foot'));
	const foot = $derived(sections.find((s) => s.group === 'foot'));

	/** Typed detail at the right of an entry: Print tags shows the number the next print takes. */
	const details = $derived<Partial<Record<NavEntry['id'], string>>>({
		printTags: printerSettings.nextTag ?? undefined,
	});
	/** Why Print tags needs a look: no tag numbers are left before 999-000. */
	const noneLeft = $derived(printerSettings.noneLeft);

	// DESIGN's 40px rows on a mouse; 44px touch targets on a wide touch device
	const ROW = $derived(
		`flex ${device.isTouch ? 'min-h-touch' : 'min-h-10'} w-full items-center gap-[10px] rounded-card px-sidebar-inset text-left font-interface text-body transition-colors`
	);
</script>

{#snippet row(entry: NavEntry)}
	{@const current = matchesRoute(entry.activeRoutes, path)}
	{#if entry.disabled}
		<button
			type="button"
			aria-disabled="true"
			title={entry.disabledTooltip}
			onclick={() => handleDisabledNavClick(entry)}
			class="{ROW} cursor-not-allowed text-ink-pencil {FOCUS_RING}"
		>
			<entry.icon size={18} aria-hidden="true" />
			<span class="flex-1">{entry.label}</span>
		</button>
	{:else if entry.id === 'add'}
		<!-- Add item: the full-width brass button under the brand line, on every device -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
		<a
			href={resolveNavHref(entry.href)}
			aria-current={current ? 'page' : undefined}
			class="mb-sm flex min-h-button-primary w-full items-center justify-center gap-sm rounded-control bg-brass-fill font-interface text-body font-bold text-on-brass {FOCUS_RING}"
		>
			<entry.icon size={20} strokeWidth={2.5} aria-hidden="true" />
			<span>{entry.label}</span>
		</a>
	{:else if entry.action === 'camera'}
		<!-- The Scan button of the Do group (wide touch devices only): opens the camera scan -->
		<button
			type="button"
			onclick={() => cameraScan.open()}
			class="mt-sm flex min-h-button-primary w-full items-center justify-center gap-sm rounded-control bg-brass-fill font-interface text-body font-bold text-on-brass {FOCUS_RING}"
		>
			<entry.icon size={20} strokeWidth={2.5} aria-hidden="true" />
			<span>{entry.label}</span>
		</button>
	{:else}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
		<a
			href={resolveNavHref(entry.href)}
			aria-current={current ? 'page' : undefined}
			class="{ROW} {current
				? 'bg-brass-wash font-bold text-ink'
				: 'font-semibold text-ink-faded hover:bg-ink/5 hover:text-ink'} {FOCUS_RING}"
		>
			<entry.icon size={18} aria-hidden="true" />
			<span class="flex-1">{entry.label}</span>
			{#if entry.id === 'printTags' && noneLeft}
				<span class="flex shrink-0 items-center gap-xs text-label font-bold text-ink">
					<TriangleAlert size={14} class="text-ink-faded" aria-hidden="true" />none left
					<span class="sr-only">(needs a look: no tag numbers are left before 999-000)</span>
				</span>
			{:else if entry.id === 'lent' || entry.id === 'gone' || entry.id === 'cleanup'}
				<NavCount id={entry.id} />
			{:else if details[entry.id]}
				<span class="shrink-0 font-record text-guide-word font-normal text-ink-faded"
					>{details[entry.id]}</span
				>
			{/if}
		</a>
	{/if}
{/snippet}

<aside
	class="fixed inset-y-0 left-0 z-40 flex w-sidebar flex-col border-r border-card-edge bg-oak-raised px-gutter pb-gutter pt-lg"
	style="view-transition-name: sidebar;"
>
	<a
		href={resolve('/')}
		class="flex items-center gap-[10px] whitespace-nowrap rounded-card px-xs pb-gutter font-interface text-body {FOCUS_RING}"
	>
		<span
			class="grid size-[30px] place-items-center rounded-card border border-card-edge bg-card-stock font-interface text-caption font-extrabold text-ink"
			aria-hidden="true">HB</span
		>
		<span class="font-extrabold text-ink"
			>Homebox <span class="font-medium text-ink-faded">Companion</span></span
		>
	</a>

	<nav class="flex min-h-0 flex-1 flex-col overflow-y-auto" aria-label="Main navigation">
		{#each body as section (section.group)}
			{#if section.label}
				<div class="mb-sm mt-[18px] border-b-[3px] border-tab-ledge">
					<span
						class="-mb-[3px] inline-block h-6 rounded-divider-tab bg-tab-ledge px-[10px] pt-xs font-interface text-caption font-extrabold text-ink"
						>{section.label}</span
					>
				</div>
			{/if}
			<ul class="flex flex-col {section.group === 'top' ? 'mt-xs' : ''}">
				{#each section.entries as entry (entry.id)}
					<li>{@render row(entry)}</li>
				{/each}
			</ul>
		{/each}
	</nav>

	<div class="border-t border-card-edge pt-sm">
		<PrinterStatus />
	</div>

	{#if foot}
		<ul aria-label="Settings">
			{#each foot.entries as entry (entry.id)}
				<li>{@render row(entry)}</li>
			{/each}
		</ul>
	{/if}
</aside>
