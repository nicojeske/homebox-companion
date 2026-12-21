<script lang="ts">
	/**
	 * Cleanup's kinds in two drawers (DESIGN.md, Cleanup): Walk a room and At the desk, each kind
	 * with its count or a check at zero. Home draws them full width; the desk's kinds pane
	 * (240px) draws the same list with `compact`. A kind whose list is not built yet shows the
	 * check until its ticket lands (`built` in `lib/cleanup/kinds.ts`).
	 */
	import { Check } from 'lucide-svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import {
		cleanupHref,
		DESK_KINDS,
		WALK_KINDS,
		type CleanupKind,
		type CleanupKindId,
	} from '$lib/cleanup/kinds';
	import { resolveNavHref } from '$lib/navigation/config';

	interface Props {
		/** Count of a kind (0 shows the check). */
		countOf: (id: CleanupKindId) => number;
		scope?: string | null;
		/** The open kind. */
		activeId?: CleanupKindId | null;
		/** The kinds pane: no blurbs. */
		compact?: boolean;
	}

	let { countOf, scope = null, activeId = null, compact = false }: Props = $props();

	const groups = [
		{ label: 'Walk a room', kinds: WALK_KINDS },
		{ label: 'At the desk', kinds: DESK_KINDS },
	];
</script>

{#snippet kindRow(kind: CleanupKind)}
	{@const n = kind.built ? countOf(kind.id) : 0}
	<li class="-mx-md">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
		<a
			href={resolveNavHref(cleanupHref(kind.id, undefined, scope))}
			aria-current={activeId === kind.id ? 'true' : undefined}
			class="flex min-h-touch items-center gap-md px-md py-sm transition-colors hover:bg-oak-raised/60 {activeId ===
			kind.id
				? 'bg-brass-wash'
				: ''} {FOCUS_RING}"
		>
			<span class="min-w-0 flex-1">
				<span class="block font-interface text-section-tab font-bold text-ink">{kind.label}</span>
				{#if !compact}
					<span class="block text-label text-ink-faded">{kind.blurb}</span>
				{/if}
			</span>
			{#if n > 0}
				<span class="shrink-0 font-record text-call-number text-ink">{n}</span>
			{:else}
				<Check size={18} class="shrink-0 text-ink-faded" aria-hidden="true" />
				<span class="sr-only">Nothing to fix</span>
			{/if}
		</a>
	</li>
{/snippet}

{#each groups as group, i (group.label)}
	<SectionTab label={group.label} flush={i === 0} />
	<DrawerList ariaLabel={group.label}>
		{#each group.kinds as kind (kind.id)}
			{@render kindRow(kind)}
		{/each}
	</DrawerList>
{/each}
