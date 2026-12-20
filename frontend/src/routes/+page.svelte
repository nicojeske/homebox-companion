<script lang="ts">
	/**
	 * Home (spec #37): a search field, the shortcut dividers (touch only) and Recently added. Two
	 * columns from 1024px: search and shortcuts on the left, Recently added on the right.
	 */
	import { onMount } from 'svelte';
	import { Search, Inbox } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { items as itemsApi } from '$lib/api/items';
	import { getIsDemoModeExplicit } from '$lib/api/settings';
	import { getScanHref, resolveNavHref } from '$lib/navigation/config';
	import { registerSearchTarget, searchQuery } from '$lib/navigation/shortcuts';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { device } from '$lib/stores/device.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ShortcutDivider from '$lib/components/ShortcutDivider.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { guideWords, homeShortcuts, recentEntry } from '$lib/components/home/home';
	import type { RecentEntry } from '$lib/components/home/home';

	let query = $state('');
	let input = $state<HTMLInputElement | null>(null);
	let entries = $state<RecentEntry[] | null>(null);
	let failed = $state(false);
	let thumbs = $state<Record<string, string>>({});

	const shortcuts = $derived(
		homeShortcuts({
			deviceKind: device.kind,
			demo: getIsDemoModeExplicit(),
			scanShelfHref: getScanHref(scanWorkflow.state.status),
		})
	);
	const words = $derived(entries ? guideWords(entries) : undefined);
	const TAB_LABELS: Record<string, string> = { move: 'Move', scanShelf: 'Shelf' };

	$effect(() => (input ? registerSearchTarget(input) : undefined));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref()
		void goto(resolveNavHref('/browse') + searchQuery(query));
	}

	onMount(() => {
		const controller = new AbortController();
		const revokers: (() => void)[] = [];
		void (async () => {
			// Wait for auth initialization so an expired token is cleared before the guard runs
			await getInitPromise();
			if (!routeGuards.home()) return;
			try {
				const recent = await itemsApi.recent(controller.signal);
				entries = recent.map(recentEntry);
				for (const e of entries) {
					if (!e.thumbnailId) continue;
					itemsApi
						.getThumbnail(e.id, e.thumbnailId, { signal: controller.signal, width: 256 })
						.then((res) => {
							if (controller.signal.aborted) return res.revoke();
							revokers.push(res.revoke);
							thumbs[e.id] = res.url;
						})
						.catch(() => {
							// the stand-in tile stays
						});
				}
			} catch {
				if (!controller.signal.aborted) {
					failed = true;
					entries = [];
				}
			}
		})();
		return () => {
			controller.abort();
			revokers.forEach((r) => r());
		};
	});
</script>

<svelte:head>
	<title>Home - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Home</h1>

<div class="grid gap-x-section lg:grid-cols-2 lg:items-start">
	<div>
		<form role="search" class="relative" onsubmit={submit}>
			<Search
				size={18}
				class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
				aria-hidden="true"
			/>
			<input
				bind:this={input}
				bind:value={query}
				type="text"
				enterkeyhint="search"
				autocomplete="off"
				placeholder="Search the catalogue"
				aria-label="Search the catalogue"
				aria-keyshortcuts="/"
				class="min-h-[44px] w-full rounded-control border border-card-edge bg-card-stock pl-[42px] pr-md font-interface text-body text-ink placeholder:text-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brass-ink"
			/>
		</form>

		{#if shortcuts.length > 0}
			<SectionTab label="Shortcuts" />
			<div class="grid grid-cols-3 gap-sm">
				{#each shortcuts as s (s.id)}
					<ShortcutDivider
						tab={TAB_LABELS[s.id] ?? s.tabLabel}
						icon={s.icon}
						label={s.label}
						href={resolveNavHref(s.href)}
					/>
				{/each}
			</div>
		{/if}
	</div>

	<div>
		<SectionTab label="Recently added" guideWords={words} />
		{#if entries === null}
			<div
				class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline"
				role="status"
				aria-label="Loading recently added items"
			>
				{#each Array(4) as _, i (i)}
					<div class="flex items-center gap-md py-[10px]">
						<Skeleton width="42px" height="42px" rounded="sm" />
						<div class="flex-1 space-y-sm">
							<Skeleton width="60%" height="14px" />
							<Skeleton width="40%" height="12px" />
						</div>
					</div>
				{/each}
			</div>
		{:else if entries.length === 0}
			<div
				class="flex flex-col items-center gap-sm rounded-card border border-dashed border-ink-pencil px-lg py-section text-center font-interface"
			>
				<Inbox size={24} class="text-ink-faded" aria-hidden="true" />
				<p class="text-body text-ink">
					{failed ? 'Could not load recently added items.' : 'Nothing added yet.'}
				</p>
				{#if !failed}
					<p class="text-label text-ink-faded">Items you add to Homebox show up here.</p>
				{/if}
			</div>
		{:else}
			<DrawerList ariaLabel="Recently added items">
				{#each entries as e (e.id)}
					<DrawerEntry
						name={e.name}
						sub={e.sub}
						callNumber={e.callNumber}
						photo={thumbs[e.id]}
						href={resolveNavHref(e.href)}
					/>
				{/each}
			</DrawerList>
		{/if}
	</div>
</div>
