import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors, shadows } from './tokens.js';

/**
 * Every `var(--name)` in the source must resolve: the name is declared somewhere in the source,
 * emitted by the theme, or set by a third party. An undeclared one fails silently in the browser
 * (the property is dropped), so no other check sees it.
 */

const SRC = join(import.meta.dirname, '../..');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name);
		if (e.isDirectory()) return sourceFiles(path);
		// Tests hold fixtures such as `var(--x)`, not styles.
		return /\.(svelte|css|ts|js)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path] : [];
	});
}

/** What tailwind-plugin.js emits per theme: `--color-<role>` and `--shadow-<name>`. */
const EMITTED = new Set([
	...Object.keys(colors.night).map((r) => `--color-${r}`),
	...Object.keys(shadows.night).map((n) => `--shadow-${n}`),
]);

/** Variables set by something other than this source. One line each: who sets it. */
const THIRD_PARTY = new Set<string>([]);

const files = sourceFiles(SRC).map((path) => ({
	path,
	text: readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, ''),
}));

const declared = new Set<string>();
for (const { text } of files) {
	// `--name:` in a stylesheet or inline style, `style:--name=` on a Svelte element, `setProperty('--name'`.
	for (const m of text.matchAll(
		/(?:^|[\s;{"'(])(--[\w-]+)\s*:|style:(--[\w-]+)|setProperty\(\s*['"`](--[\w-]+)/g
	)) {
		declared.add(m[1] ?? m[2] ?? m[3]);
	}
}

describe('css variables', () => {
	it('resolves every var(--name) reference', () => {
		const missing: string[] = [];
		for (const { path, text } of files) {
			for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
				const name = m[1];
				// `var(--color-${role})` in the theme's own templates: a prefix, not a name.
				if (name.endsWith('-') || text[(m.index ?? 0) + m[0].length] === '$') continue;
				if (declared.has(name) || EMITTED.has(name) || THIRD_PARTY.has(name)) continue;
				missing.push(`${relative(SRC, path)}: ${name} is not declared`);
			}
		}
		expect(missing).toEqual([]);
	});
});
