/**
 * Demo mode flags, set once the config arrives (routes/+layout.svelte). Reactive, so navigation and
 * pages that read them in `$derived` or markup update when the config lands after their first render.
 */
export const demoMode = $state({ on: false, explicit: false });
