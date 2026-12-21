<script lang="ts">
	/**
	 * The camera strip of the Move task (spec #44): a short camera view under the divider that
	 * reads codes continuously and hands each to the scan router (buzz and frame flash follow
	 * from the router, as for every scan). Not full-screen, no history entry, no photo fallback;
	 * the camera is released when the strip unmounts. The "n queued" pill counts scans waiting
	 * for their write.
	 */
	import { onDestroy, onMount } from 'svelte';
	import { Flashlight, FlashlightOff, X } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { CameraSession, cameraErrorKind } from '$lib/scan/camera/cameraSession.svelte';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';

	interface Props {
		/** Scans waiting for their write. */
		queued: number;
		onclose: () => void;
	}

	let { queued, onclose }: Props = $props();

	let video = $state<HTMLVideoElement>();
	let finder = $state<HTMLDivElement>();

	const session = new CameraSession({
		video: () => video,
		finder: () => finder,
		onCode: (raw) => {
			if (session.accept(raw)) void scanRouter.submit(raw);
		},
	});

	const failure = $derived.by(() => {
		const f = session.failure;
		if (!f) return null;
		if (f.kind === 'insecure') return 'The camera needs HTTPS.';
		switch (cameraErrorKind(f.error)) {
			case 'denied':
				return 'Camera permission denied. Allow it in the browser settings.';
			case 'notFound':
				return 'No camera found.';
			case 'busy':
				return 'The camera is in use by another app.';
			default:
				return 'The camera did not start.';
		}
	});

	onMount(() => void session.start());
	onDestroy(() => session.destroy());
</script>

<!-- Dark in both themes: it shows a picture, not a surface -->
<section
	data-theme="night"
	aria-label="Camera"
	class="relative h-36 overflow-hidden rounded-card bg-oak font-interface text-ink"
>
	{#if failure}
		<p class="grid h-full place-items-center px-lg text-center text-label" role="alert">
			{failure}
		</p>
	{:else}
		<!-- svelte-ignore a11y_media_has_caption -- a live camera picture has no audio -->
		<video
			bind:this={video}
			class="absolute inset-0 size-full object-cover"
			autoplay
			muted
			playsinline
			aria-hidden="true"
		></video>
		<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
			<div
				bind:this={finder}
				data-testid="strip-finder"
				class="finder relative h-[80%] w-[60%] {session.justRead ? 'finder-read' : ''}"
			>
				<span class="corner left-0 top-0 border-l-4 border-t-4"></span>
				<span class="corner right-0 top-0 border-r-4 border-t-4"></span>
				<span class="corner bottom-0 left-0 border-b-4 border-l-4"></span>
				<span class="corner bottom-0 right-0 border-b-4 border-r-4"></span>
			</div>
		</div>
		{#if session.starting}
			<p class="absolute inset-0 grid place-items-center text-label">Starting camera…</p>
		{/if}
	{/if}

	<div class="absolute inset-x-0 top-0 flex items-center gap-sm px-sm py-xs">
		{#if queued > 0}
			<span class="rounded-round bg-oak/75 px-md py-xs text-label text-ink" role="status"
				>{queued} queued</span
			>
		{/if}
		<span class="flex-1"></span>
		{#if session.torchAvailable && !failure}
			<button
				type="button"
				onclick={() => void session.toggleTorch()}
				aria-label={session.torchOn ? 'Torch off' : 'Torch on'}
				aria-pressed={session.torchOn}
				class="grid min-h-touch min-w-touch place-items-center rounded-control bg-oak/75 {session.torchOn
					? 'text-brass-ink'
					: 'text-ink-faded'} {FOCUS_RING}"
			>
				{#if session.torchOn}<Flashlight size={20} />{:else}<FlashlightOff size={20} />{/if}
			</button>
		{/if}
		<button
			type="button"
			onclick={onclose}
			aria-label="Close camera"
			class="grid min-h-touch min-w-touch place-items-center rounded-control bg-oak/75 text-ink {FOCUS_RING}"
		>
			<X size={22} />
		</button>
	</div>
</section>

<style>
	.corner {
		position: absolute;
		width: 20px;
		height: 20px;
		border-color: rgb(var(--color-brass-fill));
	}

	.finder-read .corner {
		border-color: rgb(var(--color-ok-green));
	}
</style>
