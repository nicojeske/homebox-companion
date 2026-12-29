<script lang="ts">
	import { onDestroy, onMount, untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import ShelfResumeChoice from '$lib/components/shelf/ShelfResumeChoice.svelte';
	import ShelfStepBar from '$lib/components/shelf/ShelfStepBar.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { decideEntry, previousStep, shelfPath, stepOfPath } from '$lib/shelf/entry';
	import { goToStep, startNewSession } from '$lib/shelf/navigate';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { formatAge } from '$lib/utils/formatAge';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';

	/**
	 * The shelf scan (spec #46): `/shelf/location`, `/shelf/capture`, `/shelf/review`. This layout
	 * holds what the three steps share: the session (read once here, saved as it changes), the
	 * step bar and Back, and ONE scan task, "Scanning a shelf", for all steps. A step hands its
	 * scan handler to `shelfScan.set(step, handler)`; a step without one gets the router's
	 * warning toast with Open. The Continue / Start new choice shows instead of the step when a way
	 * in meets an open session without asking to resume it (`entry.ts`).
	 */
	let { children }: { children: Snippet } = $props();

	let ready = $state(false);
	/** A way in met an open session: answered by Continue or Start new. `age` as it was then. */
	let choice = $state<{ preset: string | null; age: string } | null>(null);
	let destroyed = false;

	const routeStep = $derived(stepOfPath(page.url.pathname));
	const barStep = $derived(routeStep ?? 'location');

	onMount(() => {
		void (async () => {
			await getInitPromise();
			if (destroyed || !routeGuards.shelf()) return;
			await shelfSession.load();
			if (locationStore.flatList.length === 0) await locationNavigator.loadTree();
			if (destroyed) return;
			await enter();
			if (destroyed) return;
			ready = true;
		})();
	});

	onDestroy(() => {
		destroyed = true;
		void shelfSession.flush();
	});

	async function enter(): Promise<void> {
		const step = stepOfPath(page.url.pathname) ?? 'location';
		const preset = page.url.searchParams.get('location');
		const decision = decideEntry({
			routeStep: step,
			preset,
			resume: page.url.searchParams.has('resume'),
			// A session with nothing in it (only a shelf) is no session: no choice, nothing to resume.
			session: shelfSession.hasWork ? { step: shelfSession.step ?? 'location' } : null,
		});
		switch (decision.kind) {
			case 'start':
				await shelfSession.start(decision.location, 'capture');
				// The preset is applied once: a reload resumes the session.
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				await goto(resolveNavHref(shelfPath('capture')), { replaceState: true });
				break;
			case 'choice':
				choice = { preset, age: formatAge(shelfSession.record!.updatedAt) };
				break;
			case 'redirect':
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				await goto(resolveNavHref(shelfPath(decision.step)), { replaceState: true });
				break;
			case 'stay':
				if (!shelfSession.exists && step !== 'location')
					await goToStep('location', { replace: true });
		}
	}

	// The one scan task of the three steps. Done is no step: scans there are the app's own again.
	// The effect's teardown unregisters, also when the page closes (a task left registered would
	// swallow every later scan).
	const onDone = $derived(/\/shelf\/done\/?$/.test(page.url.pathname));
	$effect(() => {
		if (!ready || onDone) return;
		// Registering writes the router's task list: untracked, or this effect would depend on it.
		return untrack(() =>
			scanRouter.registerTask({
				label: 'Scanning a shelf',
				handles: ['location', 'entity', 'asset', 'barcode'],
				// The camera: omitted `openCamera` is the continuous full-screen camera.
				onCode: (code, raw) => shelfScan.handle(stepOfPath(page.url.pathname), code, raw),
			})
		);
	});

	// The URL leads when the browser's Back or a link moves it: the session follows. Not while the
	// choice is open (the session's own step must survive until it is answered).
	$effect(() => {
		const step = routeStep;
		if (!ready || choice !== null || !step) return;
		untrack(() => {
			if (!shelfSession.exists) {
				if (step !== 'location') void goToStep('location', { replace: true });
			} else if (shelfSession.step !== step) {
				void shelfSession.goTo(step);
			}
		});
	});

	async function continueSession(): Promise<void> {
		choice = null;
		await goToStep(shelfSession.step ?? 'location', { replace: true });
	}

	async function startNew(): Promise<void> {
		const preset = choice?.preset ?? null;
		// The choice stays up until the new session stands: with it gone, the URL effect above
		// would see no session and send the page back to Location.
		await startNewSession(preset, routeStep === 'location');
		choice = null;
	}

	async function back(): Promise<void> {
		const prev = routeStep ? previousStep(routeStep) : null;
		if (prev) await goToStep(prev);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		else await goto(resolveNavHref('/'));
	}

	const sessionPath = $derived(
		shelfSession.location ? (locationStore.pathOf(shelfSession.location) ?? '') : ''
	);
	const presetPath = $derived(choice?.preset ? locationStore.pathOf(choice.preset) : undefined);
</script>

<svelte:document onvisibilitychange={() => document.hidden && void shelfSession.flush()} />
<svelte:window onpagehide={() => void shelfSession.flush()} />

<AppContainer class="pb-section pt-sm">
	{#if ready}
		{#if routeStep}
			<BackLink
				href={previousStep(routeStep) ? shelfPath(previousStep(routeStep)!) : '/'}
				label="Back"
				onclick={() => void back()}
			/>
			<ShelfStepBar step={barStep} />
		{/if}
		{#if choice !== null}
			<ShelfResumeChoice
				path={sessionPath || 'this shelf'}
				age={choice.age}
				newPath={presetPath}
				oncontinue={() => void continueSession()}
				onstartnew={() => void startNew()}
			/>
		{:else}
			{@render children()}
		{/if}
	{/if}
</AppContainer>
