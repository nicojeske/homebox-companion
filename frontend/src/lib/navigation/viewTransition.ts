/**
 * Page transitions with the View Transitions API (progressive enhancement). Rapid navigations
 * (a burst of scans) skip transitions and abort navigations; both reject promises nobody else
 * holds, so they are swallowed here rather than surfacing as uncaught errors.
 */

interface TransitionLike {
	updateCallbackDone?: Promise<unknown>;
	ready?: Promise<unknown>;
	finished?: Promise<unknown>;
}

interface TransitionDocument {
	startViewTransition?: (update: () => Promise<void>) => TransitionLike | unknown;
}

const ignore = () => {};

/**
 * Wrap a SvelteKit navigation (from `onNavigate`) in a view transition. Returns the promise
 * SvelteKit waits for before it completes the navigation, or `undefined` without the API.
 */
export function transitionNavigation(
	doc: TransitionDocument,
	navigation: { complete: Promise<void> }
): Promise<void> | undefined {
	const start = doc.startViewTransition?.bind(doc);
	if (!start) return undefined;
	return new Promise<void>((resolve) => {
		const transition = start(async () => {
			resolve();
			await navigation.complete.catch(ignore);
		}) as TransitionLike | undefined;
		transition?.updateCallbackDone?.catch(ignore);
		transition?.ready?.catch(ignore);
		transition?.finished?.catch(ignore);
	});
}
