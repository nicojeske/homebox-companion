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
	['brass-ink', 'brass-wash', 'line or text button on a selected row or the destination divider'],
	['due-blue', 'brass-wash', 'a lent count on the active sidebar entry'],
];

/**
 * Pairs DESIGN.md implies that do not reach 4.5:1 with today's token values, with the ratio
 * measured when they were added. Each case asserts the pair still FAILS, so fixing a colour in
 * DESIGN.md and tokens.js turns it red here: then move the pair up into PAIRS.
 */
const KNOWN_GAPS: [text: string, background: string, theme: string, why: string][] = [
	// 3.22:1. DESIGN: the destination divider's 12px Pencil hint on its brass-wash body.
	['ink-pencil', 'brass-wash', 'night', 'destination divider hint'],
	// 3.81:1. DESIGN: Lent out's "1 late" in Late Red on the active (brass-wash) sidebar entry.
	['late-red', 'brass-wash', 'night', '"1 late" on the active sidebar entry'],
	// 4.11:1. A withdrawn entry's grey on a selected (brass-wash) drawer row.
	['withdrawn-grey', 'brass-wash', 'night', 'withdrawn mark on a selected row'],
	// 3.64:1 and 4.00:1. DESIGN puts the guide words "at the right end of the ledge"; today
	// SectionTab sets them on the ground just above the 3px ledge, so this only bites if they move.
	['ink-pencil', 'tab-ledge', 'night', 'guide words on the ledge fill'],
	['ink-pencil', 'tab-ledge', 'day', 'guide words on the ledge fill'],
	// 4.497:1. Brass text on a section-tab fill (no screen does this yet).
	['brass-ink', 'tab-ledge', 'day', 'brass text on a tab fill'],
];

describe.each(THEMES)('%s theme contrast', (theme) => {
	it.each(PAIRS)('%s on %s passes 4.5:1 (%s)', (text, background) => {
		const palette = colors[theme] as Record<string, string>;
		expect(palette[text], `token ${text}`).toMatch(/^#[0-9a-f]{6}$/);
		expect(palette[background], `token ${background}`).toMatch(/^#[0-9a-f]{6}$/);
		expect(contrast(palette[text], palette[background])).toBeGreaterThanOrEqual(4.5);
	});
});

describe('known contrast gaps (pairs that still fail; see KNOWN_GAPS)', () => {
	it.each(KNOWN_GAPS)('%s on %s in %s is still under 4.5:1 (%s)', (text, background, theme) => {
		const palette = colors[theme as (typeof THEMES)[number]] as Record<string, string>;
		expect(contrast(palette[text], palette[background])).toBeLessThan(4.5);
	});
});

describe('contrast check sanity', () => {
	it('measures known WCAG reference values', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
		expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
	});
});
