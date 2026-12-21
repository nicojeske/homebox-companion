/**
 * Where a screen puts the phone selection bar (spec #44): the bar takes the place of the bottom
 * tabs, which the layout owns, so a screen registers a getter and the layout draws what it says
 * (`null`: the tabs). The getter is read reactively, so it follows the selection.
 *
 *   $effect(() => selectionBar.use(() => (phoneMode ? { count, onaction, onleave } : null)));
 */
import { untrack } from 'svelte';
import type { BulkActionHandler } from './actions';

export interface PhoneBarSpec {
	count: number;
	onaction?: BulkActionHandler;
	onleave: () => void;
	/** Cleanup lists: the label of the Dismiss · reason action, in the ⋯ sheet. */
	dismissLabel?: string;
}

type Getter = () => PhoneBarSpec | null;

export class PhoneBarHost {
	private _getters = $state<Getter[]>([]);

	/** What the layout draws in place of the tabs; the latest registration that has one. */
	get bar(): PhoneBarSpec | null {
		for (let i = this._getters.length - 1; i >= 0; i--) {
			const spec = this._getters[i]();
			if (spec) return spec;
		}
		return null;
	}

	/** Register a getter; returns the cleanup that removes it. */
	use(getter: Getter): () => void {
		// Registering must not make the calling effect depend on the list it writes.
		this._getters = [...untrack(() => this._getters), getter];
		return () => {
			this._getters = untrack(() => this._getters).filter((g) => g !== getter);
		};
	}
}

export const selectionBar = new PhoneBarHost();
