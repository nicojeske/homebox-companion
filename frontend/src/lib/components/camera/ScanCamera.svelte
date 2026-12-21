<script lang="ts">
	/**
	 * The full-screen camera scan (DESIGN.md, Camera scan): a full-bleed camera view, dark in both
	 * themes, with the BLE scanner status, the torch (only when the camera track has one) and
	 * close along the top, and brass finder corners around the area that is decoded.
	 *
	 * Mounted by the root layout while `cameraScan.mode` is set. Codes are read by the
	 * self-hosted zxing reader (`$lib/scan/camera/codeReader`, loaded on first open) from the
	 * frame area under the finder at the camera's own resolution (`decodeRegion`), and handed
	 * to `cameraScan.read`: in single mode the first code closes the camera, in continuous mode
	 * each new code goes on (`RepeatGate` holds back a code that stays in view).
	 *
	 * Without a camera (no HTTPS, permission denied, none found) it offers a photo instead.
	 */
	import { onDestroy, onMount, tick } from 'svelte';
	import { beforeNavigate, pushState } from '$app/navigation';
	import { page } from '$app/state';
	import {
		Bluetooth,
		BluetoothConnected,
		BluetoothOff,
		BluetoothSearching,
		Camera,
		Flashlight,
		FlashlightOff,
		TriangleAlert,
		X,
	} from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { cameraScan, type CameraMode } from '$lib/scan/camera/cameraScan.svelte';
	import { loadCodeReader, type CodeReader } from '$lib/scan/camera/codeReader';
	import { decodeRegion } from '$lib/scan/camera/region';
	import { RepeatGate } from '$lib/scan/camera/repeatGate';
	import { createLogger } from '$lib/utils/logger';

	interface Props {
		mode: CameraMode;
	}

	let { mode }: Props = $props();

	const log = createLogger({ prefix: 'ScanCamera' });

	/** One entry of `applyConstraints({ advanced })`. */
	type ConstraintSet = NonNullable<
		NonNullable<Parameters<MediaStreamTrack['applyConstraints']>[0]>['advanced']
	>[number];

	/** After this long without a read, the hint says how to hold the phone. */
	const HINT_AFTER_MS = 8000;
	/** In continuous mode, a code read again after this long out of view counts again. */
	const REPEAT_PAUSE_MS = 1500;
	/** The decoded area reaches this share of the finder past its corners on each side. */
	const FINDER_MARGIN = 0.15;
	/** How long the finder corners stay green after a read in continuous mode. */
	const READ_MARK_MS = 400;

	let video = $state<HTMLVideoElement>();
	let finder = $state<HTMLDivElement>();
	let closeButton = $state<HTMLButtonElement>();
	let fileInput = $state<HTMLInputElement>();

	let starting = $state(true);
	let failure = $state<string | null>(null);
	/** No HTTPS: retrying the camera can't help, only a photo. */
	let insecure = $state(false);
	let torchAvailable = $state(false);
	let torchOn = $state(false);
	let justRead = $state(false);
	let showHint = $state(false);
	let readingPhoto = $state(false);

	let stream: MediaStream | null = null;
	let reader: CodeReader | null = null;
	let running = false;
	let destroyed = false;
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	let readMarkTimer: ReturnType<typeof setTimeout> | undefined;
	const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
	const gate = new RepeatGate(REPEAT_PAUSE_MS);
	const opener = typeof document !== 'undefined' ? document.activeElement : null;

	/** The BLE scanner's state, read only (the header pill and Settings connect it). */
	const ble = $derived.by(() => {
		if (!bleScanner.isSupported) return null;
		const name = bleScanner.deviceName ?? 'BLE scanner';
		switch (bleScanner.status) {
			case 'connected':
				return { icon: BluetoothConnected, text: `${name} connected`, tone: 'text-ink' };
			case 'connecting':
				return {
					icon: BluetoothSearching,
					text: 'BLE scanner connecting…',
					tone: 'text-ink-faded',
				};
			case 'reconnecting':
				return {
					icon: BluetoothSearching,
					text: 'BLE scanner reconnecting…',
					tone: 'text-ink-faded',
				};
			case 'lost':
				return { icon: BluetoothOff, text: 'BLE scanner disconnected', tone: 'text-late-red' };
			default:
				return { icon: Bluetooth, text: 'BLE scanner off', tone: 'text-ink-faded' };
		}
	});

	function cameraFailure(err: unknown): string {
		const name = err instanceof Error ? err.name : '';
		switch (name) {
			case 'NotAllowedError':
			case 'SecurityError':
				return 'Camera permission denied. Allow it in the browser settings, or take a photo.';
			case 'NotFoundError':
			case 'OverconstrainedError':
				return 'No camera found. Take a photo instead.';
			case 'NotReadableError':
				return 'The camera is in use by another app. Close it, or take a photo.';
			default:
				return `The camera did not start${err instanceof Error && err.message ? ` (${err.message})` : ''}. Take a photo instead.`;
		}
	}

	async function start(): Promise<void> {
		failure = null;
		starting = true;
		await tick(); // the video element is drawn again after a failure
		const readerReady = loadCodeReader();
		readerReady.catch(() => {}); // reported below, after the camera

		if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
			insecure = true;
			failure = 'The camera needs HTTPS. Take a photo instead.';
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
			await prepareTrack(stream.getVideoTracks()[0]);
		} catch (err) {
			log.warn('Camera did not start:', err);
			stopStream();
			failure = cameraFailure(err);
			starting = false;
			return;
		}

		try {
			reader = await readerReady;
		} catch (err) {
			log.error('Code reader did not load:', err);
			stopStream();
			failure = 'The code reader did not load. Check the connection and try again.';
			starting = false;
			return;
		}
		if (destroyed) return;
		starting = false;
		armHint();
		running = true;
		scheduleFrame();
	}

	/** Torch when the track has one; continuous focus for small tags held close. */
	async function prepareTrack(track: MediaStreamTrack | undefined): Promise<void> {
		// Torch and focus mode are camera extensions the DOM typings don't list.
		const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
		torchAvailable = caps.torch === true;
		if (track && caps.focusMode?.includes('continuous')) {
			await track
				.applyConstraints({ advanced: [{ focusMode: 'continuous' } as ConstraintSet] })
				.catch(() => {});
		}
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
		if (mode === 'single') {
			running = false;
			stopStream();
			// The camera's history entry goes first, so what the code opens takes its place.
			void leaveHistory().then(() => cameraScan.read(raw));
			return;
		}
		if (!gate.pass(raw, performance.now())) return;
		justRead = true;
		clearTimeout(readMarkTimer);
		readMarkTimer = setTimeout(() => (justRead = false), READ_MARK_MS);
		armHint();
		cameraScan.read(raw);
	}

	function armHint(): void {
		showHint = false;
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => (showHint = true), HINT_AFTER_MS);
	}

	function stopStream(): void {
		running = false;
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
		if (video) video.srcObject = null;
	}

	function close(): void {
		void leaveHistory();
		cameraScan.close();
	}

	/**
	 * Back closes only the camera: opening it adds a same-page (shallow) history entry, which
	 * Back takes off (`page.state.scanCamera` goes) even right after a fresh load, when the
	 * entry before is another document that `beforeNavigate` could not hold the page on.
	 */
	let ownsHistoryEntry = false;

	/** Take the camera's history entry off (✕, Escape, a single read); resolves once gone. */
	function leaveHistory(): Promise<void> {
		if (!ownsHistoryEntry) return Promise.resolve();
		ownsHistoryEntry = false;
		return new Promise((done) => {
			const finish = () => {
				clearTimeout(fallback);
				removeEventListener('popstate', finish);
				done();
			};
			const fallback = setTimeout(finish, 500);
			addEventListener('popstate', finish);
			history.back();
		});
	}

	$effect(() => {
		// Back took the entry off: close.
		if (!page.state.scanCamera && ownsHistoryEntry) {
			ownsHistoryEntry = false;
			cameraScan.close();
		}
	});

	async function retry(): Promise<void> {
		stopStream();
		await start();
	}

	/** Convert an iPhone HEIC photo (heic2any loads only for one). */
	async function decodablePhoto(file: File): Promise<Blob> {
		const heic = /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/.test(file.type);
		if (!heic) return file;
		const { default: heic2any } = await import('heic2any');
		const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
		return Array.isArray(converted) ? converted[0] : converted;
	}

	async function handlePhoto(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		readingPhoto = true;
		try {
			const photoReader = await loadCodeReader();
			const codes = await photoReader.read(await decodablePhoto(file));
			if (codes.length === 0) {
				failure = 'No code found in the photo. Try again, closer and sharper.';
				return;
			}
			cameraScan.read(codes[0]);
		} catch (err) {
			log.warn('Photo not read:', err);
			failure = 'The photo could not be read. Try again.';
		} finally {
			readingPhoto = false;
		}
	}

	// Back (gesture or button) closes the camera instead of leaving the screen under it; any
	// other navigation (a code that opens something, a toast's Open) closes it too.
	beforeNavigate((navigation) => {
		if (navigation.type === 'popstate') navigation.cancel();
		ownsHistoryEntry = false;
		cameraScan.close();
	});

	onMount(() => {
		pushState('', { ...page.state, scanCamera: true });
		ownsHistoryEntry = true;
		void tick().then(() => closeButton?.focus());
		void start();
	});

	onDestroy(() => {
		destroyed = true;
		stopStream();
		clearTimeout(hintTimer);
		clearTimeout(readMarkTimer);
		if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
	});
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			close();
		}
	}}
/>

<input
	bind:this={fileInput}
	type="file"
	accept="image/*"
	capture="environment"
	onchange={handlePhoto}
	class="hidden"
/>

<!-- The camera view stays dark in both themes: it shows a picture, not a surface -->
<div
	data-theme="night"
	role="dialog"
	aria-modal="true"
	aria-label={mode === 'single' ? 'Scan a code' : 'Scan codes'}
	class="fixed inset-0 z-modal flex flex-col bg-oak font-interface text-ink"
>
	{#if failure}
		<div class="flex flex-1 flex-col items-center justify-center p-section text-center">
			<div class="mb-lg grid size-16 place-items-center rounded-round bg-oak-raised">
				<TriangleAlert class="text-late-red" size={32} aria-hidden="true" />
			</div>
			<p class="mb-lg max-w-sm text-body text-ink" role="alert">{failure}</p>
			<div class="flex w-full max-w-sm flex-col gap-md">
				<Button full loading={readingPhoto} onclick={() => fileInput?.click()}>
					<Camera size={20} aria-hidden="true" />
					<span>{readingPhoto ? 'Reading…' : 'Take a photo'}</span>
				</Button>
				{#if !insecure}
					<Button variant="line" full onclick={retry}>Try the camera again</Button>
				{/if}
			</div>
		</div>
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

		<!-- The finder: the area inside the corners (and a little past them) is decoded -->
		<div class="pointer-events-none absolute inset-0 flex items-center justify-center">
			<div
				bind:this={finder}
				data-testid="camera-finder"
				class="finder relative aspect-[4/3] w-[84%] max-w-md {justRead ? 'finder-read' : ''}"
			>
				<span class="corner left-0 top-0 border-l-4 border-t-4"></span>
				<span class="corner right-0 top-0 border-r-4 border-t-4"></span>
				<span class="corner bottom-0 left-0 border-b-4 border-l-4"></span>
				<span class="corner bottom-0 right-0 border-b-4 border-r-4"></span>
			</div>
		</div>

		{#if starting}
			<div class="absolute inset-0 grid place-items-center">
				<p class="rounded-control bg-oak/75 px-md py-sm text-label text-ink">Starting camera…</p>
			</div>
		{/if}
	{/if}

	<!-- Top: scanner status, torch, close -->
	<div class="pt-safe absolute inset-x-0 top-0 flex items-center gap-sm bg-oak/75 px-md py-sm">
		{#if ble}
			<span
				class="flex min-h-touch items-center gap-xs text-label {ble.tone}"
				data-testid="camera-ble"
			>
				<ble.icon
					size={18}
					aria-hidden="true"
					class={bleScanner.connecting ? 'motion-safe:animate-pulse' : ''}
				/>
				{ble.text}
			</span>
		{/if}
		<span class="flex-1"></span>
		{#if torchAvailable && !failure}
			<button
				type="button"
				onclick={toggleTorch}
				aria-label={torchOn ? 'Torch off' : 'Torch on'}
				aria-pressed={torchOn}
				class="grid min-h-touch min-w-touch place-items-center rounded-control {torchOn
					? 'text-brass-ink'
					: 'text-ink-faded'} {FOCUS_RING}"
			>
				{#if torchOn}<Flashlight size={22} />{:else}<FlashlightOff size={22} />{/if}
			</button>
		{/if}
		<button
			bind:this={closeButton}
			type="button"
			onclick={close}
			aria-label="Close camera"
			class="grid min-h-touch min-w-touch place-items-center rounded-control text-ink {FOCUS_RING}"
		>
			<X size={24} />
		</button>
	</div>

	<!-- Bottom: what to point at, or how to hold it -->
	{#if !failure}
		<div class="pb-safe absolute inset-x-0 bottom-0 bg-oak/75 px-lg py-md text-center">
			{#if showHint}
				<p class="text-body font-semibold text-late-red" role="status">
					Hold steady, a hand's width away.
				</p>
			{:else}
				<p class="text-label text-ink-faded">
					{mode === 'single'
						? 'Point at an asset tag, a Homebox QR code or a product barcode.'
						: 'Keeps reading until you close it.'}
				</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Finder corners (DESIGN.md, Camera scan): brass, 4px thick, 28px long; Scan Green on a read. */
	.corner {
		position: absolute;
		width: 28px;
		height: 28px;
		border-color: rgb(var(--color-brass-fill));
	}

	.finder-read .corner {
		border-color: rgb(var(--color-ok-green));
	}
</style>
