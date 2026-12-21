/**
 * Physical confirmation of a scan (DESIGN.md, Frame flash): a short buzz with the
 * green frame flash on success, a triple buzz with the red frame flash on failure
 * or a no-op. `FrameFlash.svelte` (mounted in the root layout) draws the flash; the
 * motion tokens drop it under reduced motion, the buzz stays.
 */

const SUCCESS_BUZZ = 60;
const FAILURE_BUZZ = [60, 80, 60, 80, 60];

class ScanFeedback {
	/** The latest flash; `seq` changes on every signal so a repeat flash replays. */
	flash = $state<{ ok: boolean; seq: number } | null>(null);

	signal(ok: boolean): void {
		try {
			navigator.vibrate?.(ok ? SUCCESS_BUZZ : FAILURE_BUZZ);
		} catch {
			// No vibration motor, or the browser refuses without a gesture: the flash still shows.
		}
		this.flash = { ok, seq: (this.flash?.seq ?? 0) + 1 };
	}
}

export const scanFeedback = new ScanFeedback();
