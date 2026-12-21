/**
 * Apply the scan rule to a typed code (Enter in a search field, or a tap on the Open row).
 * The router's lookup, rule and `openDecision`, without the scan feedback and the queue.
 */

import { showToast } from '$lib/stores/ui.svelte';
import { peekTypedCode, type TypedCodeResult } from './typedCode';
import { openDecision } from './scanRouter.svelte';

/** Open what `query` is; `peeked` skips the lookup when the Open row already has it. */
export async function openTypedCode(query: string, peeked?: TypedCodeResult | null): Promise<void> {
	try {
		const result = peeked ?? (await peekTypedCode(query));
		if (!result) return;
		const { decision } = result;
		if (decision.open === 'search' && decision.warning) {
			void showToast(decision.warning, 'warning');
		}
		await openDecision(decision);
	} catch (err) {
		void showToast(
			`Could not open ${query.trim()}: ${err instanceof Error ? err.message : err}`,
			'error'
		);
	}
}
