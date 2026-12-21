/**
 * The full-screen camera scan (spec #39): whether it is open and in which mode. The root
 * layout draws `ScanCamera` while `mode` is set; anything may open it (the Scan button, a task).
 *
 * - `single` (outside a task): reads one code, closes, and the scan router applies the rule.
 * - `continuous` (inside a task): keeps reading, every new code goes to the router, and it
 *   closes only with ✕ (or Escape / Back).
 *
 * Touch devices only, like all scanning (spec #37).
 */
import { device } from '$lib/stores/device.svelte';
import { scanRouter } from '$lib/scan/scanRouter.svelte';

export type CameraMode = 'single' | 'continuous';

class CameraScan {
	/** The open camera's mode; `null` while closed. */
	mode = $state<CameraMode | null>(null);

	open(mode: CameraMode = 'single'): void {
		if (!device.isTouch) return;
		this.mode = mode;
	}

	close(): void {
		this.mode = null;
	}

	/** A code the camera read: handed to the scan router; in single mode the camera closes first. */
	read(raw: string): void {
		if (this.mode === null) return;
		if (this.mode === 'single') this.close();
		void scanRouter.submit(raw);
	}
}

export const cameraScan = new CameraScan();
