import { describe, expect, it } from 'vitest';
import { THEMES, colors } from './tokens.js';

/**
 * Every text/background pair DESIGN.md names, checked at WCAG AA (4.5:1) in both themes.
 * The values come straight from the token module that Tailwind and the theme store use, so a
 * token edited below the threshold fails here.
 */

/** WCAG 2.x relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** "Every ink passes 4.5:1 on ground, raised and stock." Scan Green and the Red Rule are not text. */
const INKS = [
	'ink',
	'ink-faded',
	'ink-pencil',
	'brass-ink',
	'due-blue',
	'late-red',
	'withdrawn-grey',
] as const;
const SURFACES = ['oak', 'oak-raised', 'card-stock'] as const;

const PAIRS: [text: string, background: string, why: string][] = [
	...INKS.flatMap((ink) =>
		SURFACES.map((s): [string, string, string] => [ink, s, `${ink} text on ${s}`])
	),
	['on-brass', 'brass-fill', 'primary button, scan disc and taskbar text'],
	['oak', 'ink', 'inverted toast and count badge'],
	['ink', 'tab-ledge', 'section divider tab label'],
	['ink-faded', 'tab-ledge', 'count after a section tab label; photo stand-in glyph'],
	['ink', 'brass-wash', 'destination path and selected row name'],
	['ink-faded', 'brass-wash', 'selected row sub-line'],
	['oak', 'ink-faded', 'quantity pill on a drawer entry'],
];

describe.each(THEMES)('%s theme contrast', (theme) => {
	it.each(PAIRS)('%s on %s passes 4.5:1 (%s)', (text, background) => {
		const palette = colors[theme] as Record<string, string>;
		expect(palette[text], `token ${text}`).toMatch(/^#[0-9a-f]{6}$/);
		expect(palette[background], `token ${background}`).toMatch(/^#[0-9a-f]{6}$/);
		expect(contrast(palette[text], palette[background])).toBeGreaterThanOrEqual(4.5);
	});
});

describe('contrast check sanity', () => {
	it('measures known WCAG reference values', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
		expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
	});
});
