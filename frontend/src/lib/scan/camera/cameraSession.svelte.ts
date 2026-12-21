/**
 * A running camera for the scan views (the full-screen `ScanCamera` and the Move task's
 * `CameraStrip`): the stream and its torch and focus, the frame loop, and decoding the area
 * under the finder into codes. The views keep their chrome (hints, history entry, photo
 * fallback, how a code is used) and the words of a failure.
 *
 * `start()` resolves true once frames are being read, false when it could not start
 * (`failure` says why). `accept(raw)` is the continuous mode's repeat gate: a code that stays in
 * view counts once, and `justRead` is true for a moment after one counts (the finder's green).
 */
import { tick } from 'svelte';
import { createLogger } from '$lib/utils/logger';
import { loadCodeReader, type CodeReader } from './codeReader';
import { decodeRegion } from './region';
import { RepeatGate } from './repeatGate';

const log = createLogger({ prefix: 'CameraSession' });

/** One entry of `applyConstraints({ advanced })`. */
type ConstraintSet = NonNullable<
	NonNullable<Parameters<MediaStreamTrack['applyConstraints']>[0]>['advanced']
>[number];

/** A code read again after this long out of view counts again. */
const REPEAT_PAUSE_MS = 1500;
/** The decoded area reaches this share of the finder past its corners on each side. */
const FINDER_MARGIN = 0.15;
/** How long `justRead` stays on after a read counts. */
const READ_MARK_MS = 400;

export type CameraFailure =
	/** No HTTPS (or no camera API): retrying cannot help. */
	{ kind: 'insecure' } | { kind: 'camera'; error: unknown } | { kind: 'reader'; error: unknown };

/** What a getUserMedia error means, for each view's own words. */
export function cameraErrorKind(error: unknown): 'denied' | 'notFound' | 'busy' | 'other' {
	switch (error instanceof Error ? error.name : '') {
		case 'NotAllowedError':
		case 'SecurityError':
			return 'denied';
		case 'NotFoundError':
		case 'OverconstrainedError':
			return 'notFound';
		case 'NotReadableError':
			return 'busy';
		default:
			return 'other';
	}
}

export interface CameraSessionOptions {
	video: () => HTMLVideoElement | undefined;
	finder: () => HTMLElement | undefined;
	/** Each code the reader finds in a frame (raw text). */
	onCode: (raw: string) => void;
}

export class CameraSession {
	starting = $state(true);
	failure = $state<CameraFailure | null>(null);
	torchAvailable = $state(false);
	torchOn = $state(false);
	justRead = $state(false);

	readonly #options: CameraSessionOptions;
	readonly #gate = new RepeatGate(REPEAT_PAUSE_MS);
	readonly #canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
	#stream: MediaStream | null = null;
	#reader: CodeReader | null = null;
	#running = false;
	#destroyed = false;
	#readMarkTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(options: CameraSessionOptions) {
		this.#options = options;
	}

	get running(): boolean {
		return this.#running;
	}

	async start(): Promise<boolean> {
		this.failure = null;
		this.starting = true;
		await tick(); // the video element is drawn again after a failure
		const readerReady = loadCodeReader();
		readerReady.catch(() => {}); // reported below, after the camera

		if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
			return this.#fail({ kind: 'insecure' });
		}
		try {
			this.#stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: {
					facingMode: { ideal: 'environment' },
					width: { ideal: 1920 },
					height: { ideal: 1080 },
				},
			});
			if (this.#destroyed) return this.#quit();
			const video = this.#options.video();
			if (!video) throw new Error('No video element');
			video.srcObject = this.#stream;
			await video.play();
			await this.#prepareTrack(this.#stream.getVideoTracks()[0]);
		} catch (error) {
			log.warn('Camera did not start:', error);
			return this.#fail({ kind: 'camera', error });
		}
		try {
			this.#reader = await readerReady;
		} catch (error) {
			log.error('Code reader did not load:', error);
			return this.#fail({ kind: 'reader', error });
		}
		if (this.#destroyed) return this.#quit();
		this.starting = false;
		this.#running = true;
		this.#scheduleFrame();
		return true;
	}

	/** Release the camera; `start()` runs it again. */
	stop(): void {
		this.#running = false;
		this.#stream?.getTracks().forEach((t) => t.stop());
		this.#stream = null;
		const video = this.#options.video();
		if (video) video.srcObject = null;
	}

	/** The view is gone: release the camera for good. */
	destroy(): void {
		this.#destroyed = true;
		this.stop();
		clearTimeout(this.#readMarkTimer);
	}

	async toggleTorch(): Promise<void> {
		const track = this.#stream?.getVideoTracks()[0];
		if (!track) return;
		const next = !this.torchOn;
		try {
			await track.applyConstraints({ advanced: [{ torch: next } as ConstraintSet] });
			this.torchOn = next;
		} catch (error) {
			log.warn('Torch failed:', error);
		}
	}

	/** Continuous mode: true when `raw` counts (not still in view from before); marks the read. */
	accept(raw: string): boolean {
		if (!this.#gate.pass(raw, performance.now())) return false;
		this.justRead = true;
		clearTimeout(this.#readMarkTimer);
		this.#readMarkTimer = setTimeout(() => (this.justRead = false), READ_MARK_MS);
		return true;
	}

	#fail(failure: CameraFailure): false {
		this.stop();
		this.failure = failure;
		this.starting = false;
		return false;
	}

	#quit(): false {
		this.stop();
		return false;
	}

	/** Torch when the track has one; continuous focus for small tags held close. */
	async #prepareTrack(track: MediaStreamTrack | undefined): Promise<void> {
		// Torch and focus mode are camera extensions the DOM typings don't list.
		const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
		this.torchAvailable = caps.torch === true;
		if (track && caps.focusMode?.includes('continuous')) {
			await track
				.applyConstraints({ advanced: [{ focusMode: 'continuous' } as ConstraintSet] })
				.catch(() => {});
		}
	}

	#scheduleFrame(): void {
		const video = this.#options.video();
		if (!this.#running || !video) return;
		if ('requestVideoFrameCallback' in video) {
			video.requestVideoFrameCallback(() => void this.#decodeFrame());
		} else {
			requestAnimationFrame(() => void this.#decodeFrame());
		}
	}

	async #decodeFrame(): Promise<void> {
		const video = this.#options.video();
		const reader = this.#reader;
		const canvas = this.#canvas;
		if (!this.#running || !video || !reader || !canvas) return;
		try {
			if (video.videoWidth > 0 && video.videoHeight > 0) {
				const view = video.getBoundingClientRect();
				const box = this.#options.finder()?.getBoundingClientRect();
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
					if (this.#running && codes.length > 0) this.#options.onCode(codes[0]);
				}
			}
		} catch (error) {
			log.debug('Frame not decoded:', error);
		}
		this.#scheduleFrame();
	}
}
