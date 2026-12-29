/**
 * Physical confirmation of a scan (DESIGN.md, Frame flash): a short buzz with the
 * green frame flash on success, a triple buzz with the red frame flash on failure
 * or a no-op. `FrameFlash.svelte` (mounted in the root layout) draws the flash; the
 * motion tokens drop it under reduced motion, the buzz stays.
 *
 * The Move task knows more than yes or no and signals one of four outcomes (`ScanSignal`), each
 * with its own buzz and tone, so it can be told apart without looking: moved, already there (both
 * green), returned or brought back (green), failed (red).
 *
 * **Beep on scan** (Settings > Scanner, off by default, kept on this device) adds a
 * short tone to the success feedback. The browser plays sound only once the page had
 * a tap, so right after a reload the first scans may stay silent.
 */

import { browserStorage } from '$lib/utils/browserStorage';

const SUCCESS_BUZZ = 60;
const FAILURE_BUZZ = [60, 80, 60, 80, 60];

/** What became of a scan in the Move task. */
export type ScanSignal = 'moved' | 'already' | 'returned' | 'failed';

const BUZZ: Record<ScanSignal, number | number[]> = {
	moved: SUCCESS_BUZZ,
	already: [25, 60, 25],
	returned: [60, 80, 250],
	failed: FAILURE_BUZZ,
};

/** The notes of each tone, one after another: pitch in Hz, length in seconds. */
const NOTES: Record<ScanSignal, [number, number][]> = {
	moved: [[1800, 0.08]],
	already: [
		[900, 0.06],
		[900, 0.06],
	],
	returned: [
		[1200, 0.09],
		[1800, 0.14],
	],
	failed: [[300, 0.35]],
};

/** Local storage key for Beep on scan (`'on'` when on). */
export const BEEP_STORAGE_KEY = 'hbc-scan-beep';

export interface ScanFeedbackEnv {
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
	/** Plays the outcome's tone (the success tone is `moved`'s). */
	tone: (signal: ScanSignal) => void;
}

let audio: AudioContext | null = null;

/** A short tone (the success one is about 80 ms) through Web Audio; silent where there is none. */
function playTone(signal: ScanSignal): void {
	try {
		const Context =
			globalThis.AudioContext ??
			(globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
				.webkitAudioContext;
		if (!Context) return;
		audio ??= new Context();
		if (audio.state === 'suspended') void audio.resume().catch(() => {});
		let start = audio.currentTime;
		for (const [pitch, length] of NOTES[signal]) {
			const oscillator = audio.createOscillator();
			const gain = audio.createGain();
			oscillator.type = 'sine';
			oscillator.frequency.value = pitch;
			gain.gain.setValueAtTime(0.2, start);
			gain.gain.exponentialRampToValueAtTime(0.001, start + length);
			oscillator.connect(gain).connect(audio.destination);
			oscillator.start(start);
			oscillator.stop(start + length + 0.01);
			start += length + 0.05;
		}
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
		if (on) this.#env.tone('moved');
	}

	/** `true` / `false` are every scan's two signals; the Move task passes its outcome. */
	signal(result: boolean | ScanSignal): void {
		const outcome = result === true ? 'moved' : result === false ? 'failed' : result;
		const ok = outcome !== 'failed';
		try {
			navigator.vibrate?.(BUZZ[outcome]);
		} catch {
			// No vibration motor, or the browser refuses without a gesture: the flash still shows.
		}
		// A plain `false` stays silent; only the Move task's failure has a tone.
		if (result !== false && this.beep) this.#env.tone(outcome);
		this.flash = { ok, seq: (this.flash?.seq ?? 0) + 1 };
	}
}

export const scanFeedback = new ScanFeedback({ storage: browserStorage(), tone: playTone });
