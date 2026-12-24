/**
 * A fresh camera shot on its way in: every Camera button hands the photo here before adding it,
 * and Crop & rotate opens on it (`CameraShotReview`, drawn by the root layout, so no sheet or
 * strip around the button can clip it). Nothing is added, uploaded or read by the AI until
 * "Use photo". Photos from the gallery, a drop or a paste don't come through here.
 */
class CameraShot {
	/** The shot waiting for an answer; null when there is none. */
	file = $state.raw<File | null>(null);
	#answer: ((file: File | null) => void) | null = null;

	/** Resolves with the photo to add (cropped, or the shot itself), or null when it was discarded. */
	review(file: File): Promise<File | null> {
		this.finish(null);
		this.file = file;
		return new Promise((resolve) => (this.#answer = resolve));
	}

	finish(result: File | null): void {
		const answer = this.#answer;
		this.#answer = null;
		this.file = null;
		answer?.(result);
	}

	/** What asked for `file` is gone (another item came up, say): the shot has nowhere to go. */
	abandon(file: File | null): void {
		if (file && this.file === file) this.finish(null);
	}
}

export const cameraShot = new CameraShot();
