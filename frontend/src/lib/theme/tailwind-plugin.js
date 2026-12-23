/**
 * Tailwind plugin for the night drawer look: every DESIGN.md colour role as a CSS variable with a
 * Night value set (`:root`, `[data-theme="night"]`) and a Day value set (`[data-theme="day"]`),
 * exposed as Tailwind colours under the role name; the type, radius, spacing and shadow scales;
 * the desk layout widths (`max-w-detail-pane`, `grid-cols-list-detail`); and the shared scan
 * motion, switched off under `prefers-reduced-motion: reduce`.
 *
 * The values live in tokens.js; class names are the token keys there (`bg-card-stock`,
 * `text-typed-entry`, `rounded-card`, `p-gutter`, `shadow-card-lift`, `animate-card-pull`).
 */
import plugin from 'tailwindcss/plugin';
import {
	borderRadius,
	colors,
	fontFamily,
	fontSize,
	motion,
	shadows,
	spacing,
	widths,
	zIndex,
} from './tokens.js';

/** '#2b261e' -> '43 38 30', the channel form `rgb(var(--x) / <alpha-value>)` needs. */
function channels(/** @type {string} */ hex) {
	return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
}

/** @param {'night' | 'day'} theme */
function themeVariables(theme) {
	/** @type {Record<string, string>} */
	const vars = {};
	for (const [role, hex] of Object.entries(colors[theme])) vars[`--color-${role}`] = channels(hex);
	for (const [name, value] of Object.entries(shadows[theme])) vars[`--shadow-${name}`] = value;
	return vars;
}

const colorClasses = Object.fromEntries(
	Object.keys(colors.night).map((role) => [role, `rgb(var(--color-${role}) / <alpha-value>)`])
);

const shadowClasses = {
	...Object.fromEntries(Object.keys(shadows.night).map((n) => [n, `var(--shadow-${n})`])),
	'task-frame': 'inset 0 0 0 3px rgb(var(--color-brass-fill))',
	'flash-ok': 'inset 0 0 0 10px rgb(var(--color-ok-green))',
	'flash-fail': 'inset 0 0 0 10px rgb(var(--color-late-red))',
};

export default plugin(
	({ addBase, addUtilities }) => {
		addBase({
			':root, [data-theme="night"]': { ...themeVariables('night'), colorScheme: 'dark' },
			'[data-theme="day"]': { ...themeVariables('day'), colorScheme: 'light' },
		});

		/** @type {Record<string, any>} */
		const utilities = {};
		/** @type {Record<string, any>} */
		const reduced = {};
		for (const [name, { animation, keyframes }] of Object.entries(motion)) {
			utilities[`@keyframes hb-${name}`] = keyframes;
			utilities[`.animate-${name}`] = { animation };
			reduced[`.animate-${name}`] = name.startsWith('frame-flash')
				? { animation: 'none', opacity: '0' }
				: { animation: 'none' };
		}
		addUtilities({ ...utilities, '@media (prefers-reduced-motion: reduce)': reduced });
	},
	{
		theme: {
			extend: {
				colors: colorClasses,
				fontFamily,
				fontSize,
				borderRadius,
				spacing,
				maxWidth: {
					'detail-pane': widths['detail-pane'],
					'top-bar-field': widths['top-bar-field'],
				},
				gridTemplateColumns: {
					'list-detail': `minmax(${widths['list-pane-min']}, ${widths['list-pane-max']}) minmax(0, 1fr)`,
					'cleanup-three': `${widths['cleanup-kinds']} minmax(${widths['cleanup-list-min']}, ${widths['cleanup-list-max']}) minmax(0, 1fr)`,
					'cleanup-two': `minmax(${widths['cleanup-list-min']}, ${widths['cleanup-list-max']}) minmax(0, 1fr)`,
					'list-fill-detail': `minmax(0, 1fr) ${widths['detail-pane']}`,
				},
				boxShadow: shadowClasses,
				zIndex,
			},
		},
	}
);
