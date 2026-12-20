import { afterEach, describe, expect, it } from 'vitest';
import { demoMode } from './demoMode.svelte';
import { getIsDemoMode, getIsDemoModeExplicit, setDemoMode } from './settings';

// Vitest runs Svelte's server runtime, where effects never run, so reactivity itself is checked in
// the browser (demo mode greys Chat in the More sheet and sidebar). This pins the wiring: the
// getters read the rune-backed `demoMode` state that the shell's `$derived` values subscribe to.
describe('demo mode flags', () => {
	afterEach(() => setDemoMode(false, false));

	it('live in the shared reactive state', () => {
		expect(getIsDemoModeExplicit()).toBe(false);
		setDemoMode(true, true);
		expect(demoMode).toEqual({ on: true, explicit: true });
		expect(getIsDemoMode()).toBe(true);
		expect(getIsDemoModeExplicit()).toBe(true);
	});
});
