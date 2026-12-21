<script lang="ts">
	/**
	 * The camera strip of the Move task (spec #44): a short camera view under the divider that
	 * reads codes continuously and hands each to the scan router (buzz and frame flash follow
	 * from the router, as for every scan). Not full-screen, no history entry, no photo fallback;
	 * the camera is released when the strip unmounts. The "n queued" pill counts scans waiting
	 * for their write.
	 */
	import { onDestroy, onMount, tick } from 'svelte';
	import { Flashlight, FlashlightOff, X } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { loadCodeReader, type CodeReader } from '$lib/scan/camera/codeReader';
	import { decodeRegion } from '$lib/scan/camera/region';
	import { RepeatGate } from '$lib/scan/camera/repeatGate';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { createLogger } from '$lib/utils/logger';

	interface Props {
		/** Scans waiting for their write. */
		queued: number;
		onclose: () => void;
	}

	let { queued, onclose }: Props = $props();

	const log = createLogger({ prefix: 'CameraStrip' });

	type ConstraintSet = NonNullable<
		NonNullable<Parameters<MediaStreamTrack['applyConstraints']>[0]>['advanced']
	>[number];

	/** A code read again after this long out of view counts again. */
	const REPEAT_PAUSE_MS = 1500;
	/** The decoded area reaches this share of the finder past its corners on each side. */
	const FINDER_MARGIN = 0.15;
	const READ_MARK_MS = 400;

	let video = $state<HTMLVideoElement>();
	let finder = $state<HTMLDivElement>();
	let starting = $state(true);
	let failure = $state<string | null>(null);
	let torchAvailable = $state(false);
	let torchOn = $state(false);
	let justRead = $state(false);

	let stream: MediaStream | null = null;
	let reader: CodeReader | null = null;
	let running = false;
	let destroyed = false;
	let readMarkTimer: ReturnType<typeof setTimeout> | undefined;
	const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
	const gate = new RepeatGate(REPEAT_PAUSE_MS);

	function cameraFailure(err: unknown): string {
		switch (err instanceof Error ? err.name : '') {
			case 'NotAllowedError':
			case 'SecurityError':
				return 'Camera permission denied. Allow it in the browser settings.';
			case 'NotFoundError':
			case 'OverconstrainedError':
				return 'No camera found.';
			case 'NotReadableError':
				return 'The camera is in use by another app.';
			default:
				return 'The camera did not start.';
		}
	}

	async function start(): Promise<void> {
		await tick();
		const readerReady = loadCodeReader();
		readerReady.catch(() => {});
		if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
			failure = 'The camera needs HTTPS.';
			starting = false;
			return;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: {
					facingMode: { ideal: 'environment' },
					width: { ideal: 1920 },
					height: { ideal: 1080 },
				},
			});
			if (destroyed) return stopStream();
			if (!video) throw new Error('No video element');
			video.srcObject = stream;
			await video.play();
			const track = stream.getVideoTracks()[0];
			const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
			torchAvailable = caps.torch === true;
			if (track && caps.focusMode?.includes('continuous')) {
				await track
					.applyConstraints({ advanced: [{ focusMode: 'continuous' } as ConstraintSet] })
					.catch(() => {});
			}
			reader = await readerReady;
		} catch (err) {
			log.warn('Camera strip did not start:', err);
			stopStream();
			failure = cameraFailure(err);
			starting = false;
			return;
		}
		if (destroyed) return stopStream();
		starting = false;
		running = true;
		scheduleFrame();
	}

	function scheduleFrame(): void {
		if (!running || !video) return;
		if ('requestVideoFrameCallback' in video) {
			video.requestVideoFrameCallback(() => void decodeFrame());
		} else {
			requestAnimationFrame(() => void decodeFrame());
		}
	}

	async function decodeFrame(): Promise<void> {
		if (!running || !video || !reader || !canvas) return;
		try {
			if (video.videoWidth > 0 && video.videoHeight > 0) {
				const view = video.getBoundingClientRect();
				const box = finder?.getBoundingClientRect();
				const r = decodeRegion(
					{ width: video.videoWidth, height: video.videoHeight },
					{ width: view.width, height: view.height },
					box
						? {
								x: box.left - view.left,
								y: box.top - view.top,
								width: box.width,
								height: box.height,
							}
						: { x: 0, y: 0, width: 0, height: 0 },
					FINDER_MARGIN
				);
				canvas.width = r.dw;
				canvas.height = r.dh;
				const ctx = canvas.getContext('2d', { willReadFrequently: true });
				if (ctx) {
					ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, r.dw, r.dh);
					const codes = await reader.read(ctx.getImageData(0, 0, r.dw, r.dh));
					if (running && codes.length > 0) handleCode(codes[0]);
				}
			}
		} catch (err) {
			log.debug('Frame not decoded:', err);
		}
		scheduleFrame();
	}

	function handleCode(raw: string): void {
		if (!gate.pass(raw, performance.now())) return;
		justRead = true;
		clearTimeout(readMarkTimer);
		readMarkTimer = setTimeout(() => (justRead = false), READ_MARK_MS);
		void scanRouter.submit(raw);
	}

	async function toggleTorch(): Promise<void> {
		const track = stream?.getVideoTracks()[0];
		if (!track) return;
		const next = !torchOn;
		try {
			await track.applyConstraints({ advanced: [{ torch: next } as ConstraintSet] });
			torchOn = next;
		} catch (err) {
			log.warn('Torch failed:', err);
		}
	}

	function stopStream(): void {
		running = false;
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
		if (video) video.srcObject = null;
	}

	onMount(() => void start());

	onDestroy(() => {
		destroyed = true;
		stopStream();
		clearTimeout(readMarkTimer);
	});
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
				class="finder relative h-[80%] w-[60%] {justRead ? 'finder-read' : ''}"
			>
				<span class="corner left-0 top-0 border-l-4 border-t-4"></span>
				<span class="corner right-0 top-0 border-r-4 border-t-4"></span>
				<span class="corner bottom-0 left-0 border-b-4 border-l-4"></span>
				<span class="corner bottom-0 right-0 border-b-4 border-r-4"></span>
			</div>
		</div>
		{#if starting}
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
		{#if torchAvailable && !failure}
			<button
				type="button"
				onclick={toggleTorch}
				aria-label={torchOn ? 'Torch off' : 'Torch on'}
				aria-pressed={torchOn}
				class="grid min-h-touch min-w-touch place-items-center rounded-control bg-oak/75 {torchOn
					? 'text-brass-ink'
					: 'text-ink-faded'} {FOCUS_RING}"
			>
				{#if torchOn}<Flashlight size={20} />{:else}<FlashlightOff size={20} />{/if}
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
