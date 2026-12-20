/**
 * Theme Store - which night-drawer theme is showing (Night or Day) and the Appearance choice.
 *
 * The theme follows the system light/dark setting unless Settings -> Appearance picks one; the
 * choice is remembered per device in local storage. The store paints the page by setting
 * `<html data-theme="night|day">` and the `theme-color` meta. The first paint is handled earlier by
 * the inline script in app.html, which reads the same storage key.
 *
 * To keep part of the page dark in both themes (the camera view), put `data-theme="night"` on its
 * root element: the Night token values apply to that subtree.
 */
import { colors, type Theme } from '$lib/theme/tokens.js';

export type { Theme };
export type ThemePreference = 'system' | Theme;

/** Local storage key; app.html's pre-paint script reads the same key. */
export const THEME_STORAGE_KEY = 'hbc-theme';

/** The browser parts the store needs, injectable for tests. */
export interface ThemeEnv {
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
	prefersLight: {
		matches: boolean;
		addEventListener(type: 'change', cb: (e: { matches: boolean }) => void): void;
	} | null;
	document: {
		documentElement: { dataset: Record<string, string | undefined> };
		querySelector(selector: string): { content: string } | null;
	} | null;
}

function isTheme(value: unknown): value is Theme {
	return value === 'night' || value === 'day';
}

class ThemeStore {
	private _preference = $state<ThemePreference>('system');
	private _systemTheme = $state<Theme>('night');
	private readonly env: ThemeEnv | null;

	constructor(env: ThemeEnv | null) {
		this.env = env;
		const saved = safely(() => env?.storage?.getItem(THEME_STORAGE_KEY));
		if (isTheme(saved)) this._preference = saved;
		if (env?.prefersLight) {
			this._systemTheme = env.prefersLight.matches ? 'day' : 'night';
			env.prefersLight.addEventListener('change', (e) => {
				this._systemTheme = e.matches ? 'day' : 'night';
				this.apply();
			});
		}
		this.apply();
	}

	/** The Appearance choice: System, Night (Dark) or Day (Light). */
	get preference(): ThemePreference {
		return this._preference;
	}

	/** The theme showing now. */
	get theme(): Theme {
		return this._preference === 'system' ? this._systemTheme : this._preference;
	}

	setPreference(preference: ThemePreference): void {
		this._preference = preference;
		safely(() => {
			if (preference === 'system') this.env?.storage?.removeItem(THEME_STORAGE_KEY);
			else this.env?.storage?.setItem(THEME_STORAGE_KEY, preference);
		});
		this.apply();
	}

	private apply(): void {
		const doc = this.env?.document;
		if (!doc) return;
		const theme = this.theme;
		doc.documentElement.dataset.theme = theme;
		const meta = doc.querySelector('meta[name="theme-color"]');
		if (meta) meta.content = colors[theme].oak;
	}
}

/** Storage can throw (private mode, blocked cookies); the theme then just isn't remembered. */
function safely<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

export function createThemeStore(env: ThemeEnv | null): ThemeStore {
	return new ThemeStore(env);
}

function browserEnv(): ThemeEnv | null {
	if (typeof window === 'undefined') return null;
	return {
		storage: safely(() => window.localStorage) ?? null,
		prefersLight: window.matchMedia?.('(prefers-color-scheme: light)') ?? null,
		document: window.document as unknown as ThemeEnv['document'],
	};
}

export const themeStore = createThemeStore(browserEnv());
