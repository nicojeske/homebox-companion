/**
 * The shelf scan's scan hook (spec #46): `/shelf/+layout.svelte` registers ONE scan task for all
 * three steps and hands every handled code to whatever the current step registered here, so the
 * task strip and camera never flicker between steps. A step calls `shelfScan.set(step, handler)`
 * when it mounts and the returned function when it goes. A step without a handler gets the
 * router's warning with Open.
 */
import type { TaskOutcome } from '$lib/scan/router.svelte';
import type { ShelfStep } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';

export type ShelfScanHandler = (
	code: ScannedCode,
	raw: string
) => TaskOutcome | Promise<TaskOutcome>;

export class ShelfScan {
	#handlers: Partial<Record<ShelfStep, ShelfScanHandler>> = {};

	set(step: ShelfStep, handler: ShelfScanHandler): () => void {
		this.#handlers[step] = handler;
		return () => {
			if (this.#handlers[step] === handler) delete this.#handlers[step];
		};
	}

	async handle(step: ShelfStep | null, code: ScannedCode, raw: string): Promise<TaskOutcome> {
		const handler = step ? this.#handlers[step] : undefined;
		return handler ? handler(code, raw) : { notForTask: null };
	}
}

export const shelfScan = new ShelfScan();
