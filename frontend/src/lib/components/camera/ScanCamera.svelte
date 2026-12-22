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
	 * In continuous mode a card at the bottom edge says what became of each read
	 * (`$lib/scan/camera/cameraResult`): it pulls up for a new read and changes in place when an
	 * answer comes later. Toasts stay above it.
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
		CircleCheck,
		Flashlight,
		FlashlightOff,
		Info,
		LoaderCircle,
		TriangleAlert,
		X,
	} from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import TagNumberText from '$lib/components/TagNumberText.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
	import { cameraScan, type CameraMode } from '$lib/scan/camera/cameraScan.svelte';
	import { CameraSession, cameraErrorKind } from '$lib/scan/camera/cameraSession.svelte';
	import { loadCodeReader } from '$lib/scan/camera/codeReader';
	import { createLogger } from '$lib/utils/logger';
	import { publishHeight } from '$lib/utils/publishHeight';

	interface Props {
		mode: CameraMode;
	}

	let { mode }: Props = $props();

	const log = createLogger({ prefix: 'ScanCamera' });

	/** After this long without a read, the hint says how to hold the phone. */
	const HINT_AFTER_MS = 8000;
	let video = $state<HTMLVideoElement>();
	let finder = $state<HTMLDivElement>();
	let closeButton = $state<HTMLButtonElement>();
	let fileInput = $state<HTMLInputElement>();
	let foot = $state<HTMLDivElement>();

	/** Why there is no camera picture (or why the photo failed); the page then offers a photo. */
	let photoFailure = $state<string | null>(null);
	let showHint = $state(false);
	let readingPhoto = $state(false);

	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	const session = new CameraSession({
		video: () => video,
		finder: () => finder,
		onCode: (raw) => handleCode(raw),
	});
	const starting = $derived(session.starting);
	/** No HTTPS: retrying the camera can't help, only a photo. */
	const insecure = $derived(session.failure?.kind === 'insecure');
	const failure = $derived(photoFailure ?? cameraFailureText());
	const result = $derived(cameraResult.current);
	const RESULT_ICONS = { ok: CircleCheck, info: Info, wait: LoaderCircle, fail: TriangleAlert };

	$effect(() => (foot ? publishHeight(foot, '--camera-foot-height') : undefined));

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

	function cameraFailureText(): string | null {
		const f = session.failure;
		if (!f) return null;
		if (f.kind === 'insecure') return 'The camera needs HTTPS. Take a photo instead.';
		if (f.kind === 'reader')
			return 'The code reader did not load. Check the connection and try again.';
		const err = f.error;
		switch (cameraErrorKind(err)) {
			case 'denied':
				return 'Camera permission denied. Allow it in the browser settings, or take a photo.';
			case 'notFound':
				return 'No camera found. Take a photo instead.';
			case 'busy':
				return 'The camera is in use by another app. Close it, or take a photo.';
			default:
				return `The camera did not start${err instanceof Error && err.message ? ` (${err.message})` : ''}. Take a photo instead.`;
		}
	}

	async function start(): Promise<void> {
		photoFailure = null;
		if (await session.start()) armHint();
	}

	function handleCode(raw: string): void {
		if (mode === 'single') {
			session.stop();
			// The camera's history entry goes first, so what the code opens takes its place.
			void leaveHistory().then(() => cameraScan.read(raw));
			return;
		}
		if (!session.accept(raw)) return;
		armHint();
		cameraScan.read(raw);
	}

	function armHint(): void {
		showHint = false;
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => (showHint = true), HINT_AFTER_MS);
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

	/** Take the camera's history entry off (however it closes, but for Back); resolves once gone. */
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
		session.stop();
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
				photoFailure = 'No code found in the photo. Try again, closer and sharper.';
				return;
			}
			photoFailure = null;
			// As in `handleCode`: what the code opens takes the camera's place in the history.
			if (mode === 'single') await leaveHistory();
			cameraScan.read(codes[0]);
		} catch (err) {
			log.warn('Photo not read:', err);
			photoFailure = 'The photo could not be read. Try again.';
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
		session.destroy();
		// Closed from outside (a question needs an answer): its entry is still there.
		void leaveHistory();
		clearTimeout(hintTimer);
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
				class="finder relative aspect-[4/3] w-[84%] max-w-md {session.justRead
					? 'finder-read'
					: ''}"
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
	<div class="pt-safe absolute inset-x-0 top-0 bg-oak/75">
		<div class="flex items-center gap-sm px-md py-sm">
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
			{#if session.torchAvailable && !failure}
				<button
					type="button"
					onclick={() => void session.toggleTorch()}
					aria-label={session.torchOn ? 'Torch off' : 'Torch on'}
					aria-pressed={session.torchOn}
					class="grid min-h-touch min-w-touch place-items-center rounded-control {session.torchOn
						? 'text-brass-ink'
						: 'text-ink-faded'} {FOCUS_RING}"
				>
					{#if session.torchOn}<Flashlight size={22} />{:else}<FlashlightOff size={22} />{/if}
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
	</div>

	<!-- Bottom: what became of the last read, and what to point at or how to hold it -->
	<div bind:this={foot} class="absolute inset-x-0 bottom-0 {failure ? 'pb-safe' : ''}">
		<div role="status" class="mx-auto max-w-xl px-md">
			{#if result}
				{@const ResultIcon = RESULT_ICONS[result.tone]}
				{#key result.read}
					<div
						data-testid="camera-result"
						class="mb-md flex items-center gap-md rounded-card border border-card-edge bg-card-stock px-gutter py-md shadow-card-lift animate-card-pull"
					>
						<ResultIcon
							size={20}
							aria-hidden="true"
							class="shrink-0 {result.tone === 'fail'
								? 'text-late-red'
								: 'text-ink-faded'} {result.tone === 'wait' ? 'motion-safe:animate-spin' : ''}"
						/>
						<p
							class="min-w-0 flex-1 break-words text-body font-semibold {result.tone === 'fail'
								? 'text-late-red'
								: 'text-ink'}"
						>
							<TagNumberText text={result.text} />
						</p>
						{#if result.action}
							{@const { label, run } = result.action}
							<Button variant="line" size="sm" onclick={() => void run()}>{label}</Button>
						{/if}
					</div>
				{/key}
			{/if}
		</div>
		{#if !failure}
			<div class="pb-safe relative bg-oak/75">
				<div class="px-lg py-md text-center">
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
			</div>
		{/if}
	</div>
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
