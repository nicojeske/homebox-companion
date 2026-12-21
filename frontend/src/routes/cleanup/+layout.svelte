<script lang="ts">
	/**
	 * Cleanup (spec #45): `/cleanup`, `/cleanup/<kind>`, `/cleanup/<kind>/<subject>`. The layout
	 * owns the page for the whole subtree, so going from Home to a list to a fix (and Back) keeps
	 * its counts and rows; the three route files are empty on purpose. The URL is the state: the
	 * kind, the open row and `?in=<location id>` (the scope). Mouse devices too: no Scan needed.
	 */
	import { onMount, untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CleanupView from '$lib/components/cleanup/CleanupView.svelte';
	import RoomWalkView from '$lib/components/cleanup/RoomWalkView.svelte';
	import OneAtATimeView from '$lib/components/cleanup/OneAtATimeView.svelte';
	import { parseQueueScope } from '$lib/cleanup/queue';
	import { cleanupHref, kindById } from '$lib/cleanup/kinds';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { cleanupPage } from '$lib/workflows/cleanup.svelte';
	import { oneAtATime } from '$lib/workflows/oneAtATime.svelte';
	import { roomWalk } from '$lib/workflows/roomWalk.svelte';

	let { children }: { children?: Snippet } = $props();

	let ready = $state(false);

	const kindParam = $derived(page.params.kind);
	const kind = $derived(kindById(kindParam)?.id);
	const scope = $derived(page.url.searchParams.get('in'));
	const subject = $derived(page.params.subject);
	// `/cleanup/one-at-a-time` is its own route (a static segment wins over `[kind]`).
	const walking = $derived(page.route.id?.endsWith('/one-at-a-time') ?? false);
	// `/cleanup/walk/<room>` too (touch devices only): a static segment wins over `[kind]`.
	const walkRoom = $derived(page.route.id?.endsWith('/walk/[room]') ? page.params.room : undefined);
	const queueScope = $derived(parseQueueScope(page.url.searchParams));

	onMount(() => {
		let gone = false;
		void getInitPromise().then(() => {
			if (gone) return;
			if (walkRoom ? routeGuards.cleanupWalk() : routeGuards.cleanup()) ready = true;
		});
		return () => {
			gone = true;
		};
	});

	// An unknown kind in the URL is Home.
	$effect(() => {
		if (ready && kindParam && !kind) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved here
			void goto(resolveNavHref(cleanupHref(undefined, undefined, scope)), { replaceState: true });
		}
	});

	// The numbers and the open list follow the kind and the scope; opening another row doesn't reload them.
	$effect(() => {
		if (!ready) return;
		const next = { scope, kind };
		// Loading reads and writes the page's state: only the URL is this effect's input.
		untrack(() => void cleanupPage.open(next));
	});
</script>

<svelte:head>
	<title>Cleanup - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Cleanup</h1>

{#if ready}
	{#if walkRoom}
		<RoomWalkView walk={roomWalk} roomId={walkRoom} />
	{:else if walking}
		<OneAtATimeView page={cleanupPage} queue={oneAtATime} scope={queueScope} />
	{:else}
		<CleanupView page={cleanupPage} {kind} {subject} />
	{/if}
{/if}
{@render children?.()}
