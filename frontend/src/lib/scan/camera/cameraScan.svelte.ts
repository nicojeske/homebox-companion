/**
 * The full-screen camera scan (spec #39): whether it is open and in which mode. The root
 * layout draws `ScanCamera` while `mode` is set; anything may open it (the Scan button, a task).
 *
 * - `single` (outside a task): reads one code, closes, and the scan router applies the rule.
 * - `continuous` (inside a task): keeps reading, every new code goes to the router, and it
 *   closes with ✕ (or Escape / Back), or when the task ends (Open on a warning leaves it).
 *
 * Without a mode, `open` picks by the scan router: continuous while a task holds the scans
 * (the Scan button inside a task), single otherwise.
 *
 * A continuous camera shows what became of each code on its card (`cameraResult`).
 *
 * Touch devices only, like all scanning (spec #37).
 */
import { device } from '$lib/stores/device.svelte';
import { scanRouter } from '$lib/scan/scanRouter.svelte';
import { cameraResult } from './cameraResult.svelte';

export type CameraMode = 'single' | 'continuous';

class CameraScan {
	/** The open camera's mode; `null` while closed. */
	mode = $state<CameraMode | null>(null);

	open(mode?: CameraMode): void {
		if (!device.isTouch) return;
		// A task with a camera of its own (the Move task's strip) opens that, not the full-screen one.
		if (mode === undefined) {
			const own = scanRouter.activeTask?.openCamera;
			if (own) return own();
		}
		this.mode = mode ?? (scanRouter.activeTask ? 'continuous' : 'single');
		if (this.mode === 'continuous') cameraResult.open();
	}

	/** The task holding the scans ended: a continuous camera, which was reading for it, closes. */
	taskEnded(): void {
		if (this.mode === 'continuous') this.close();
	}

	close(): void {
		this.mode = null;
		cameraResult.close();
	}

	/** A code the camera read: handed to the scan router; in single mode the camera closes first. */
	read(raw: string): void {
		if (this.mode === null) return;
		if (this.mode === 'single') this.close();
		void scanRouter.submit(raw);
	}
}

export const cameraScan = new CameraScan();
