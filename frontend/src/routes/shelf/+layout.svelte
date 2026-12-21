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
	import { goToStep } from '$lib/shelf/navigate';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';

	/**
	 * The shelf scan (spec #46): `/shelf/location`, `/shelf/capture`, `/shelf/review`. This layout
	 * holds what the three steps share: the session (read once here, saved as it changes), the
	 * step bar and Back, and ONE scan task, "Scanning a shelf", for all steps. A step hands its
	 * scan handler to `shelfScan.set(step, handler)`; a step without one gets the router's
	 * warning toast with Open. The Continue / Start new choice shows above the step when a way in
	 * with a preset location meets an open session.
	 */
	let { children }: { children: Snippet } = $props();

	let ready = $state(false);
	/** The preset a way in named while a session was open: answered by Continue or Start new. */
	let choicePreset = $state<string | null>(null);
	let unregister: (() => void) | null = null;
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
			// Never register after the page closed: a task left registered swallows every later scan.
			unregister = scanRouter.registerTask({
				label: 'Scanning a shelf',
				handles: ['location', 'entity', 'asset', 'barcode'],
				// The camera: omitted `openCamera` is the continuous full-screen camera.
				onCode: (code, raw) => shelfScan.handle(stepOfPath(page.url.pathname), code, raw),
			});
			ready = true;
		})();
	});

	onDestroy(() => {
		destroyed = true;
		unregister?.();
		void shelfSession.flush();
	});

	async function enter(): Promise<void> {
		const step = stepOfPath(page.url.pathname) ?? 'location';
		const preset = page.url.searchParams.get('location');
		const decision = decideEntry({
			routeStep: step,
			preset,
			session: shelfSession.exists ? { step: shelfSession.step ?? 'location' } : null,
		});
		switch (decision.kind) {
			case 'start':
				await shelfSession.start(decision.location, 'capture');
				// The preset is applied once: a reload resumes the session.
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				await goto(resolveNavHref(shelfPath('capture')), { replaceState: true });
				break;
			case 'choice':
				choicePreset = preset;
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

	// The URL leads when the browser's Back or a link moves it: the session follows. Not while the
	// choice is open (the session's own step must survive until it is answered).
	$effect(() => {
		const step = routeStep;
		if (!ready || choicePreset !== null || !step) return;
		untrack(() => {
			if (!shelfSession.exists) {
				if (step !== 'location') void goToStep('location', { replace: true });
			} else if (shelfSession.step !== step) {
				void shelfSession.goTo(step);
			}
		});
	});

	async function continueSession(): Promise<void> {
		choicePreset = null;
		await goToStep(shelfSession.step ?? 'location', { replace: true });
	}

	async function startNew(): Promise<void> {
		const preset = choicePreset;
		choicePreset = null;
		await shelfSession.discard();
		if (preset && routeStep !== 'location') {
			await shelfSession.start(preset, 'capture');
			await goToStep('capture', { replace: true });
		}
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
		{#if choicePreset !== null}
			<ShelfResumeChoice
				path={sessionPath || 'this shelf'}
				oncontinue={() => void continueSession()}
				onstartnew={() => void startNew()}
			/>
		{/if}
		{@render children()}
	{/if}
</AppContainer>
