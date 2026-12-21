/**
 * Cleanup's layout rules (DESIGN.md, Desk layout > Cleanup), apart from the DOM:
 * - `screens` (below 1024px): pushed screens, Home → a kind's list → the fix, each with Back.
 * - `two` (1024 to 1280px): the list and the fix side by side; the kinds pane collapses to a
 *   select at the top of the list.
 * - `three` (1280px and wider): kinds 240px | list 340–400px | fix, closing with ×.
 */
import { paneMode } from '$lib/components/panes/listDetail';

export type CleanupLayout = 'screens' | 'two' | 'three';
/** The screen a route is on; on the phone it is the only one shown. */
export type CleanupScreen = 'home' | 'list' | 'fix';

const BY_PANE_MODE = { single: 'screens', stack: 'two', split: 'three' } as const;

export function cleanupLayout(width: { wide: boolean; split: boolean }): CleanupLayout {
	return BY_PANE_MODE[paneMode(width)];
}

/** `/cleanup` is Home, `/cleanup/<kind>` the list, `/cleanup/<kind>/<subject>` the fix. */
export function cleanupScreen(route: { kind?: string; subject?: string }): CleanupScreen {
	if (!route.kind) return 'home';
	return route.subject ? 'fix' : 'list';
}
