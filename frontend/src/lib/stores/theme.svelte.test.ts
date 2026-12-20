import { describe, expect, it } from 'vitest';
import { createThemeStore, THEME_STORAGE_KEY, type ThemeEnv } from './theme.svelte';

/** Browser boundaries the store talks to: local storage, the colour-scheme media query, the page. */
function fakeEnv(opts: { systemLight?: boolean; stored?: string } = {}) {
	const store = new Map<string, string>();
	if (opts.stored !== undefined) store.set(THEME_STORAGE_KEY, opts.stored);
	const listeners: ((e: { matches: boolean }) => void)[] = [];
	const media = {
		matches: opts.systemLight ?? false,
		addEventListener: (_: 'change', cb: (e: { matches: boolean }) => void) => listeners.push(cb),
	};
	const meta = { content: '#1a1025' };
	const root = { dataset: {} as Record<string, string | undefined> };
	const env: ThemeEnv = {
		storage: {
			getItem: (k) => store.get(k) ?? null,
			setItem: (k, v) => void store.set(k, v),
			removeItem: (k) => void store.delete(k),
		},
		prefersLight: media,
		document: {
			documentElement: root,
			querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? meta : null),
		},
	};
	return {
		env,
		store,
		root,
		meta,
		setSystemLight(matches: boolean) {
			media.matches = matches;
			for (const cb of listeners) cb({ matches });
		},
	};
}

describe('theme store', () => {
	it('follows the system setting by default and paints the page', () => {
		const f = fakeEnv({ systemLight: true });
		const theme = createThemeStore(f.env);
		expect(theme.preference).toBe('system');
		expect(theme.theme).toBe('day');
		expect(f.root.dataset.theme).toBe('day');
		expect(f.meta.content).toBe('#e8dcc4'); // Day ground
	});

	it('follows a live change of the system setting', () => {
		const f = fakeEnv({ systemLight: false });
		const theme = createThemeStore(f.env);
		expect(theme.theme).toBe('night');
		f.setSystemLight(true);
		expect(theme.theme).toBe('day');
		expect(f.root.dataset.theme).toBe('day');
		f.setSystemLight(false);
		expect(theme.theme).toBe('night');
		expect(f.meta.content).toBe('#15120e'); // Night ground
	});

	it('remembers an explicit choice per device and stops following the system', () => {
		const f = fakeEnv({ systemLight: true });
		const theme = createThemeStore(f.env);
		theme.setPreference('night');
		expect(f.store.get(THEME_STORAGE_KEY)).toBe('night');
		expect(theme.theme).toBe('night');
		expect(f.root.dataset.theme).toBe('night');
		f.setSystemLight(true);
		expect(theme.theme).toBe('night');
	});

	it('restores the saved choice on the next visit', () => {
		const f = fakeEnv({ systemLight: false, stored: 'day' });
		const theme = createThemeStore(f.env);
		expect(theme.preference).toBe('day');
		expect(theme.theme).toBe('day');
	});

	it('goes back to following the system when set to System', () => {
		const f = fakeEnv({ systemLight: false, stored: 'day' });
		const theme = createThemeStore(f.env);
		theme.setPreference('system');
		expect(f.store.has(THEME_STORAGE_KEY)).toBe(false);
		expect(theme.theme).toBe('night');
		expect(f.root.dataset.theme).toBe('night');
	});

	it('ignores an unknown saved value', () => {
		const f = fakeEnv({ systemLight: true, stored: 'sepia' });
		const theme = createThemeStore(f.env);
		expect(theme.preference).toBe('system');
		expect(theme.theme).toBe('day');
	});

	it('works without a browser (no storage, no media query, no page)', () => {
		const theme = createThemeStore(null);
		expect(theme.theme).toBe('night');
		theme.setPreference('day');
		expect(theme.theme).toBe('day');
	});
});
