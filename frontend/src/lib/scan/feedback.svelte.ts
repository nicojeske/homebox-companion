/**
 * Physical confirmation of a scan (DESIGN.md, Frame flash): a short buzz with the
 * green frame flash on success, a triple buzz with the red frame flash on failure
 * or a no-op. `FrameFlash.svelte` (mounted in the root layout) draws the flash; the
 * motion tokens drop it under reduced motion, the buzz stays.
 *
 * **Beep on scan** (Settings > Scanner, off by default, kept on this device) adds a
 * short tone to the success feedback. The browser plays sound only once the page had
 * a tap, so right after a reload the first scans may stay silent.
 */

import { browserStorage } from '$lib/utils/browserStorage';

const SUCCESS_BUZZ = 60;
const FAILURE_BUZZ = [60, 80, 60, 80, 60];

/** Local storage key for Beep on scan (`'on'` when on). */
export const BEEP_STORAGE_KEY = 'hbc-scan-beep';

export interface ScanFeedbackEnv {
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
	/** Plays the short success tone. */
	tone: () => void;
}

let audio: AudioContext | null = null;

/** A short high tone (about 80 ms) through Web Audio; silent where there is none. */
function playTone(): void {
	try {
		const Context =
			globalThis.AudioContext ??
			(globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
				.webkitAudioContext;
		if (!Context) return;
		audio ??= new Context();
		if (audio.state === 'suspended') void audio.resume().catch(() => {});
		const start = audio.currentTime;
		const oscillator = audio.createOscillator();
		const gain = audio.createGain();
		oscillator.type = 'sine';
		oscillator.frequency.value = 1800;
		gain.gain.setValueAtTime(0.2, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
		oscillator.connect(gain).connect(audio.destination);
		oscillator.start(start);
		oscillator.stop(start + 0.09);
	} catch {
		// No audio output, or the browser refuses: the buzz and flash still show.
	}
}

export class ScanFeedback {
	/** The latest flash; `seq` changes on every signal so a repeat flash replays. */
	flash = $state<{ ok: boolean; seq: number } | null>(null);
	/** Beep on scan: a short tone with the success feedback. */
	beep = $state(false);

	readonly #env: ScanFeedbackEnv;

	constructor(env: ScanFeedbackEnv) {
		this.#env = env;
		try {
			this.beep = env.storage?.getItem(BEEP_STORAGE_KEY) === 'on';
		} catch {
			this.beep = false;
		}
	}

	/** Switch Beep on scan; switching it on plays the tone once (and unlocks audio on the tap). */
	setBeep(on: boolean): void {
		this.beep = on;
		try {
			if (on) this.#env.storage?.setItem(BEEP_STORAGE_KEY, 'on');
			else this.#env.storage?.removeItem(BEEP_STORAGE_KEY);
		} catch {
			// Private mode or full storage: the choice lasts until the page closes.
		}
		if (on) this.#env.tone();
	}

	signal(ok: boolean): void {
		try {
			navigator.vibrate?.(ok ? SUCCESS_BUZZ : FAILURE_BUZZ);
		} catch {
			// No vibration motor, or the browser refuses without a gesture: the flash still shows.
		}
		if (ok && this.beep) this.#env.tone();
		this.flash = { ok, seq: (this.flash?.seq ?? 0) + 1 };
	}
}

export const scanFeedback = new ScanFeedback({ storage: browserStorage(), tone: playTone });
