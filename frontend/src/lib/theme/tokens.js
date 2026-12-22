/**
 * Night drawer design tokens: the one source for Tailwind (tailwind-plugin.js), the theme store,
 * the pre-paint script check and the contrast test. Values come from DESIGN.md (Colors, Day theme,
 * Typography, Shapes, Elevation, Motion). Night and Day share every role; only the values differ.
 *
 * Plain JS (with JSDoc types) so tailwind.config.js can import it without a TS loader.
 */

/** @typedef {'night' | 'day'} Theme */

/** @type {readonly Theme[]} */
export const THEMES = ['night', 'day'];

/**
 * Mix two #rrggbb colours in sRGB, `amount` of the first (like `color-mix(in srgb, a p%, b)`).
 * @param {string} a
 * @param {string} b
 * @param {number} amount 0..1
 */
function mix(a, b, amount) {
	const channel = (/** @type {string} */ hex, /** @type {number} */ i) =>
		parseInt(hex.slice(i, i + 2), 16);
	return (
		'#' +
		[1, 3, 5]
			.map((i) => Math.round(channel(a, i) * amount + channel(b, i) * (1 - amount)))
			.map((c) => c.toString(16).padStart(2, '0'))
			.join('')
	);
}

/**
 * Adds the brass wash (destination divider, selected row): brass fill mixed into card stock.
 * @template {{ 'brass-fill': string, 'card-stock': string }} T
 * @param {T} base the roles without the brass wash
 * @param {number} washAmount share of brass fill mixed into card stock
 * @returns {T & { 'brass-wash': string }}
 */
function withWash(base, washAmount) {
	return { ...base, 'brass-wash': mix(base['brass-fill'], base['card-stock'], washAmount) };
}

/** Colour roles per theme, keyed by the Tailwind colour name (`bg-oak`, `text-ink-faded`, ...). */
export const colors = {
	night: withWash(
		{
			oak: '#15120e', // screen ground, text on the toast, rod notch fill
			'oak-raised': '#1f1a14', // tab bar, search field, chips, slips, tag pills
			'card-stock': '#2b261e', // index cards, drawers, shortcut dividers
			'tab-ledge': '#3d3529', // section divider tab and its 3px ledge
			'card-edge': '#3d3529', // 1px borders and hairlines
			'ruled-line': '#37322a', // lines between drawer entries and card fields
			ink: '#f2ead9', // primary text
			'ink-faded': '#c8bca4', // secondary text: sub-lines, paths, labels
			'ink-pencil': '#978c77', // tertiary text (12px+), dashed outlines
			'brass-fill': '#d9b46c', // primary button, scan disc, taskbar, task frame
			'brass-ink': '#d9b46c', // brass as text, outline or focus ring
			'on-brass': '#15120e', // text on a brass fill
			'due-blue': '#8fb8e8', // lent or due, nothing else
			'late-red': '#ff6b57', // overdue, any failed action (scan, save, request), delete
			'withdrawn-grey': '#a8a090', // withdrawn
			'ok-green': '#78d49e', // success: scan read or finished action, as a fill (never text)
			'red-rule': '#c0503f', // decorative rule under a card head line (not text)
		},
		0.16
	),
	day: withWash(
		{
			oak: '#e8dcc4',
			'oak-raised': '#f2e9d8',
			'card-stock': '#fbf6ea',
			'tab-ledge': '#d6c6a3',
			'card-edge': '#d2c3a3',
			'ruled-line': '#e6dccb',
			ink: '#1d1913',
			'ink-faded': '#4d4334',
			'ink-pencil': '#665a46',
			'brass-fill': '#c99d48',
			'brass-ink': '#6f4e0e',
			'on-brass': '#1d1913',
			'due-blue': '#22599c',
			'late-red': '#a82a17',
			'withdrawn-grey': '#5f594d',
			'ok-green': '#187040',
			'red-rule': '#c0503f',
		},
		0.22
	),
};

/** Theme-dependent shadows (DESIGN.md Shadow Vocabulary; Day values from the Day theme). */
export const shadows = {
	night: {
		'card-lift': '0 6px 14px rgba(0, 0, 0, 0.4)',
		'disc-lift': '0 0 0 5px rgb(var(--color-oak-raised)), 0 8px 16px rgba(0, 0, 0, 0.55)',
		'toast-lift': '0 10px 24px rgba(0, 0, 0, 0.55)',
	},
	day: {
		'card-lift': '0 1px 0 rgba(70, 50, 20, 0.1), 0 6px 14px rgba(70, 50, 20, 0.14)',
		'disc-lift': '0 0 0 5px rgb(var(--color-oak-raised)), 0 6px 14px rgba(70, 50, 20, 0.3)',
		'toast-lift': '0 10px 24px rgba(50, 35, 10, 0.25)',
	},
};

export const fontFamily = {
	/** Courier Prime: anything typed onto a card (names, call numbers, values, stamps). */
	record: ['"Courier Prime"', 'ui-monospace', 'monospace'],
	/** Libre Franklin: everything the app itself says. */
	interface: ['"Libre Franklin"', 'system-ui', 'sans-serif'],
};

/**
 * Type scale as Tailwind fontSize entries: [size, { lineHeight, letterSpacing, fontWeight }].
 * Family is separate (font-record / font-interface); Count and Body also want `tabular-nums`.
 * @type {Record<string, [string, { lineHeight: string, letterSpacing?: string, fontWeight: string }]>}
 */
export const fontSize = {
	count: ['46px', { lineHeight: '0.95', letterSpacing: '-0.03em', fontWeight: '800' }],
	headline: ['23px', { lineHeight: '1.1', letterSpacing: '-0.01em', fontWeight: '800' }],
	'card-name': ['22px', { lineHeight: '1.15', fontWeight: '700' }],
	'typed-entry': ['15px', { lineHeight: '1.25', fontWeight: '700' }],
	'call-number': ['13px', { lineHeight: '1.25', fontWeight: '700' }],
	'call-number-lg': ['17px', { lineHeight: '1.25', fontWeight: '700' }],
	stamp: ['15px', { lineHeight: '1.2', letterSpacing: '0.04em', fontWeight: '700' }],
	'guide-word': ['12px', { lineHeight: '1.3', fontWeight: '400' }],
	body: ['15px', { lineHeight: '1.45', fontWeight: '400' }],
	'section-tab': ['14px', { lineHeight: '1.2', fontWeight: '800' }],
	label: ['13px', { lineHeight: '1.3', fontWeight: '400' }],
	caption: ['12px', { lineHeight: '1.25', fontWeight: '600' }],
	// Variants DESIGN.md names in its Hierarchy text rather than as their own role:
	/** Primary button label: the Section Tab face at 16px. */
	'button-label': ['16px', { lineHeight: '1.25', fontWeight: '800' }],
	/** A sentence on a slip: Body at 16px. */
	slip: ['16px', { lineHeight: '1.45', fontWeight: '400' }],
	/** The smaller "of 3" beside a Count, in Faded Ink. */
	'count-of': ['20px', { lineHeight: '1', fontWeight: '600' }],
};

export const borderRadius = {
	tag: '3px',
	card: '4px',
	control: '6px',
	'section-tab': '7px 7px 0 0',
	'divider-tab': '6px 6px 0 0',
	round: '50%',
};

export const spacing = {
	hairline: '2px',
	xs: '4px',
	sm: '8px',
	md: '12px',
	gutter: '14px',
	lg: '16px',
	section: '24px',
	isolate: '48px',
	/** A drawer entry's top and bottom padding. */
	'entry-y': '10px',
	/** Between paired attention cards. */
	pair: '10px',
	/** A search field's text inset, past its magnifier. */
	'field-icon': '42px',
	/** The round selection check on a drawer entry (DESIGN.md, Selection). */
	check: '22px',
	/** The notification dot (DESIGN.md, Tab bar). */
	'badge-dot': '9px',
};

/** Layers. `dialog` (a question) lies over `modal` (sheets, 60) and under `overlay` (100). */
export const zIndex = {
	dialog: '70',
};

/** Desk layout widths (DESIGN.md, Desk layout). */
export const widths = {
	/** List and detail: the list pane's narrowest and widest. */
	'list-pane-min': '380px',
	'list-pane-max': '460px',
	/** List and detail: the detail pane's widest. */
	'detail-pane': '620px',
	/** Cleanup's panes: the kinds pane, and its list pane's narrowest and widest. */
	'cleanup-kinds': '240px',
	'cleanup-list-min': '340px',
	'cleanup-list-max': '400px',
	/** The top bar's search field, at its widest. */
	'top-bar-field': '560px',
};

/** Shared ease-out curve for the scan motion (no bounce). */
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** Shared motion, by animation class suffix (`animate-card-pull`, ...). */
export const motion = {
	'card-pull': {
		animation: `hb-card-pull 520ms ${EASE_OUT} both`,
		keyframes: {
			from: { transform: 'translateY(110%)' },
			to: { transform: 'none' },
		},
	},
	'card-file': {
		animation: `hb-card-file 560ms ${EASE_OUT} both`,
		keyframes: {
			'0%': { transform: 'translateY(-34px) rotate(-2.5deg)', opacity: '0' },
			'55%': { opacity: '1' },
			'100%': { transform: 'none', opacity: '1' },
		},
	},
	/** The wash over a filed card whose item was scanned again; its element rests at opacity 0. */
	'row-flash': {
		animation: `hb-row-flash 1200ms ${EASE_OUT}`,
		keyframes: {
			'0%, 35%': { opacity: '1' },
			'100%': { opacity: '0' },
		},
	},
	'frame-flash': {
		animation: `hb-frame-flash 700ms ${EASE_OUT} forwards`,
		keyframes: {
			from: { opacity: '1' },
			to: { opacity: '0' },
		},
	},
	'frame-flash-fail': {
		animation: `hb-frame-flash-fail 700ms ${EASE_OUT} forwards`,
		keyframes: {
			'0%, 30%, 60%': { opacity: '1' },
			'15%, 45%': { opacity: '0.2' },
			'100%': { opacity: '0' },
		},
	},
};
