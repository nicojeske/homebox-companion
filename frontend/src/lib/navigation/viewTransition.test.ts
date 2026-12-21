import { describe, expect, it } from 'vitest';
import { transitionNavigation } from './viewTransition';

/** A ViewTransition the browser skipped (a newer one started): every promise rejects. */
function skippingDocument() {
	return {
		startViewTransition(update: () => Promise<void>) {
			const done = update();
			const skipped = () =>
				Promise.reject(new DOMException('Transition was skipped', 'AbortError'));
			return { updateCallbackDone: done, ready: skipped(), finished: skipped() };
		},
	};
}

describe('transitionNavigation', () => {
	it('lets the navigation go on at once', async () => {
		const navigation = { complete: Promise.resolve() };
		await expect(transitionNavigation(skippingDocument(), navigation)).resolves.toBeUndefined();
	});

	it('swallows a skipped transition and an aborted navigation (rapid scans), leaving nothing unhandled', async () => {
		const aborted = Promise.reject(new Error('navigation aborted'));
		await transitionNavigation(skippingDocument(), { complete: aborted });
		// Unhandled rejections fail the run; give them a turn to surface.
		await new Promise((r) => setTimeout(r, 10));
		expect(true).toBe(true);
	});

	it('does nothing without the View Transitions API', () => {
		expect(transitionNavigation({}, { complete: Promise.resolve() })).toBeUndefined();
	});
});
