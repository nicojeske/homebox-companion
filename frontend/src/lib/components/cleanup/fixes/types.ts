import type { Component } from 'svelte';
import type { ItemProblem } from '$lib/api/items';
import type { NeedsALook } from '$lib/workflows/needsALook.svelte';

/** What a fix component is given: the block's state (the Catch-all place, the Vague reason). */
export interface FixProps {
	look: NeedsALook;
}

/** One problem's row in the Needs a look block. */
export interface FixSpec {
	/** The sentence naming the problem; a fix reads its facts from `look`. */
	text(look: NeedsALook): string;
	/**
	 * The fix's buttons, drawn before the Dismissal. It acts on the open item
	 * (`itemDetailWorkflow`: the block lives inside the item view). None yet: the row shows its
	 * sentence and the Dismissal only.
	 */
	fix?: Component<FixProps>;
}

export type FixRegistry = Record<ItemProblem, FixSpec>;
