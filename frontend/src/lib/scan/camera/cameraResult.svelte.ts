/**
 * What the full-screen camera says about a scan (spec #192, #197): the card at its bottom edge.
 * The camera covers the screen a scan lands on, so while it reads for a task the outcome is shown
 * here. `cameraScan` opens and closes it; `ScanCamera` draws `current`.
 *
 * - The scan router calls `start` for each code it hands to a task ("Looking up 000-107…") and
 *   puts a plain "used while adding" there when the task says nothing itself.
 * - A task says more with `show`. It returns an update for an answer that comes later (a product
 *   lookup), which does nothing once another result is on the card.
 * - `tellScan` is for a message that needs saying with or without a camera: the card while there
 *   is one, else a toast; a button (Open) goes with either. Only toasts with Undo are shown beside
 *   the card (above it): an Undo has to outlast the next read.
 *
 * `show` and `start` return null when no camera shows results.
 */
import { showToast } from '$lib/stores/ui.svelte';

export interface ScanResult {
	/** `ok`: it was used. `info`: worth knowing. `wait`: an answer is coming. `fail`: it was not used. */
	tone: 'ok' | 'info' | 'wait' | 'fail';
	text: string;
	/** A button on the card. */
	action?: { label: string; run(): unknown };
}

/** Replaces the result it was returned for; does nothing once that is off the card. */
export type ScanResultUpdate = (next: ScanResult) => void;

/** Where results go. */
export interface ScanResultCard {
	/** A new read. */
	start(result: ScanResult): ScanResultUpdate | null;
	/** What the newest read did. */
	show(result: ScanResult): ScanResultUpdate | null;
}

class CameraResult implements ScanResultCard {
	#on = false;
	#reads = 0;
	#current = $state.raw<(ScanResult & { read: number }) | null>(null);

	/** The result on the card; `read` is another number for every new read (the card pulls up). */
	get current(): (ScanResult & { read: number }) | null {
		return this.#current;
	}

	/** A camera that keeps reading opened: results show from here on. */
	open(): void {
		this.#on = true;
		this.#current = null;
	}

	close(): void {
		this.#on = false;
		this.#current = null;
	}

	start(result: ScanResult): ScanResultUpdate | null {
		this.#reads++;
		return this.show(result);
	}

	show(result: ScanResult): ScanResultUpdate | null {
		if (!this.#on) return null;
		let mine = this.#put(result);
		return (next) => {
			if (this.#current === mine) mine = this.#put(next);
		};
	}

	#put(result: ScanResult) {
		return (this.#current = { ...result, read: this.#reads });
	}
}

export const cameraResult = new CameraResult();

const TONES = { success: 'ok', info: 'info', warning: 'fail', error: 'fail' } as const;

/** Tell the person something about a scan: on the camera's card, or as a toast without one. */
export function tellScan(
	message: string,
	type: keyof typeof TONES,
	action?: ScanResult['action']
): void {
	if (cameraResult.show({ tone: TONES[type], text: message, action })) return;
	if (action) showToast(message, type, undefined, { action });
	else showToast(message, type);
}
