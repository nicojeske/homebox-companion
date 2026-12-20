import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { THEME_STORAGE_KEY } from '$lib/stores/theme.svelte';
import { colors } from './tokens.js';

const appHtml = readFileSync(fileURLToPath(new URL('../../app.html', import.meta.url)), 'utf8');

/** The inline script in app.html that sets the theme before first paint. */
function prePaintScript(): string {
	const scripts = [...appHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
	const script = scripts.find((s) => s.includes('data-theme') || s.includes('dataset.theme'));
	if (!script) throw new Error('no pre-paint theme script in app.html');
	return script;
}

/** Runs the pre-paint script against a fake page, as the browser would before rendering. */
function runPrePaint(opts: { stored?: string; systemLight: boolean; storageThrows?: boolean }) {
	const meta = { content: '#000000' };
	const root = { dataset: {} as Record<string, string> };
	const localStorage = {
		getItem(key: string) {
			if (opts.storageThrows) throw new Error('SecurityError');
			return key === THEME_STORAGE_KEY ? (opts.stored ?? null) : null;
		},
	};
	const matchMedia = (q: string) => ({
		matches: q === '(prefers-color-scheme: light)' ? opts.systemLight : !opts.systemLight,
	});
	const document = {
		documentElement: root,
		querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? meta : null),
	};
	new Function('localStorage', 'matchMedia', 'document', prePaintScript())(
		localStorage,
		matchMedia,
		document
	);
	return { theme: root.dataset.theme, themeColor: meta.content };
}

describe('app.html pre-paint theme', () => {
	it('applies the saved Day choice before first paint', () => {
		expect(runPrePaint({ stored: 'day', systemLight: false })).toEqual({
			theme: 'day',
			themeColor: '#e8dcc4',
		});
	});

	it('applies the saved Night choice even when the system is light', () => {
		expect(runPrePaint({ stored: 'night', systemLight: true })).toEqual({
			theme: 'night',
			themeColor: '#15120e',
		});
	});

	it('follows the system setting when nothing is saved', () => {
		expect(runPrePaint({ systemLight: true }).theme).toBe('day');
		expect(runPrePaint({ systemLight: false }).theme).toBe('night');
	});

	it('paints the theme-color with the same ground as the tokens', () => {
		expect(runPrePaint({ stored: 'day', systemLight: false }).themeColor).toBe(colors.day.oak);
		expect(runPrePaint({ stored: 'night', systemLight: false }).themeColor).toBe(colors.night.oak);
	});

	it('still follows the system when storage is blocked', () => {
		expect(runPrePaint({ systemLight: true, storageThrows: true }).theme).toBe('day');
	});
});

describe('app.html fonts', () => {
	it('requests no font from a CDN (fonts are bundled)', () => {
		expect(appHtml).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
	});
});
