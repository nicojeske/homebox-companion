import { describe, expect, it } from 'vitest';
import postcss, { type Root } from 'postcss';
import tailwindcss from 'tailwindcss';
import config from '../../../tailwind.config.js';

/**
 * Compiles the real Tailwind config over a snippet of markup and reads the generated CSS, the way
 * the browser gets it. Expected values are DESIGN.md literals.
 */
async function compile(classes: string): Promise<Root> {
	const result = await postcss([
		tailwindcss({
			...config,
			content: [{ raw: `<div class="${classes}"></div>`, extension: 'html' }],
			corePlugins: { preflight: false },
		}),
	]).process('@tailwind base; @tailwind utilities;', { from: undefined });
	return result.root;
}

/** Declarations of the rule with exactly this selector, outside any at-rule unless `inMedia`. */
function decls(root: Root, selector: string, inMedia?: string): Record<string, string> {
	const out: Record<string, string> = {};
	root.walkRules((rule) => {
		const parent = rule.parent;
		const media = parent?.type === 'atrule' ? (parent as { params: string }).params : undefined;
		if (media !== inMedia) return;
		if (!rule.selectors.includes(selector)) return;
		rule.walkDecls((d) => {
			out[d.prop] = d.value;
		});
	});
	return out;
}

describe('night drawer colour roles', () => {
	it('exposes a role as a class backed by a per-theme variable', async () => {
		const root = await compile('text-ink bg-card-stock');
		expect(decls(root, '.text-ink').color).toContain('var(--color-ink)');
		expect(decls(root, '.bg-card-stock')['background-color']).toContain('var(--color-card-stock)');
		// Night is the default; Day re-sets the same variables.
		expect(decls(root, ':root')['--color-ink']).toBe('242 234 217'); // #f2ead9
		expect(decls(root, '[data-theme="day"]')['--color-ink']).toBe('29 25 19'); // #1d1913
		expect(decls(root, '[data-theme="day"]')['--color-card-stock']).toBe('251 246 234'); // #fbf6ea
	});

	it('lets a subtree force Night inside Day (the camera view)', async () => {
		const root = await compile('bg-oak');
		expect(decls(root, '[data-theme="night"]')['--color-oak']).toBe('21 18 14'); // #15120e
	});

	it('supports opacity modifiers for scrims', async () => {
		const root = await compile('bg-oak/60');
		expect(decls(root, '.bg-oak\\/60')['background-color']).toBe('rgb(var(--color-oak) / 0.6)');
	});

	it('has dropped the old indigo palette', async () => {
		const classes = [
			'bg-primary-500',
			'text-success-500',
			'bg-error-500',
			'text-warning-400',
			'text-accent',
		];
		const root = await compile(classes.join(' '));
		for (const cls of classes) {
			expect(Object.keys(decls(root, `.${cls}`))).toEqual([]);
		}
		// Tailwind's own neutral scale is not the old app palette.
		const neutral = await compile('text-neutral-200');
		expect(Object.values(decls(neutral, '.text-neutral-200')).join(' ')).not.toContain(
			'226 232 240'
		);
	});
});

describe('night drawer scales', () => {
	it('provides type roles, font families, radius, spacing and shadows', async () => {
		const root = await compile(
			'text-card-name font-record font-interface rounded-card rounded-section-tab p-gutter shadow-card-lift'
		);
		expect(decls(root, '.text-card-name')).toMatchObject({
			'font-size': '22px',
			'line-height': '1.15',
			'font-weight': '700',
		});
		expect(decls(root, '.font-record')['font-family']).toMatch(/^"Courier Prime"/);
		expect(decls(root, '.font-interface')['font-family']).toMatch(/^"Libre Franklin"/);
		expect(decls(root, '.rounded-card')['border-radius']).toBe('4px');
		expect(decls(root, '.rounded-section-tab')['border-radius']).toBe('7px 7px 0 0');
		expect(decls(root, '.p-gutter').padding).toBe('14px');
		expect(decls(root, '.shadow-card-lift')['--tw-shadow']).toContain('var(--shadow-card-lift)');
		expect(decls(root, ':root')['--shadow-card-lift']).toBe('0 6px 14px rgba(0, 0, 0, 0.4)');
		expect(decls(root, '[data-theme="day"]')['--shadow-card-lift']).toBe(
			'0 1px 0 rgba(70, 50, 20, 0.1), 0 6px 14px rgba(70, 50, 20, 0.14)'
		);
	});
});

describe('desk layout widths and small measures', () => {
	it('provides the pane and top-bar widths from tokens.js (DESIGN.md, Desk layout)', async () => {
		const root = await compile(
			'max-w-detail-pane max-w-top-bar-field grid-cols-list-detail grid-cols-list-fill-detail'
		);
		expect(decls(root, '.max-w-detail-pane')['max-width']).toBe('620px');
		expect(decls(root, '.max-w-top-bar-field')['max-width']).toBe('560px');
		expect(decls(root, '.grid-cols-list-detail')['grid-template-columns']).toBe(
			'minmax(380px, 460px) minmax(0, 1fr)'
		);
		expect(decls(root, '.grid-cols-list-fill-detail')['grid-template-columns']).toBe(
			'minmax(0, 1fr) 620px'
		);
	});

	it('provides the Cleanup pane grids: kinds | list | fix, and list | fix (DESIGN.md, Cleanup)', async () => {
		const root = await compile('grid-cols-cleanup-three grid-cols-cleanup-two');
		expect(decls(root, '.grid-cols-cleanup-three')['grid-template-columns']).toBe(
			'240px minmax(340px, 400px) minmax(0, 1fr)'
		);
		expect(decls(root, '.grid-cols-cleanup-two')['grid-template-columns']).toBe(
			'minmax(340px, 400px) minmax(0, 1fr)'
		);
	});

	it('provides the entry, card-pair, field-icon and badge-dot measures', async () => {
		const root = await compile('py-entry-y gap-pair pl-field-icon size-badge-dot');
		expect(decls(root, '.py-entry-y')['padding-top']).toBe('10px');
		expect(decls(root, '.gap-pair').gap).toBe('10px');
		expect(decls(root, '.pl-field-icon')['padding-left']).toBe('42px');
		expect(decls(root, '.size-badge-dot').width).toBe('9px');
	});
});

describe('shared motion', () => {
	const ANIMATIONS = ['card-pull', 'card-file', 'row-flash', 'frame-flash', 'frame-flash-fail'];

	it.each([
		['card-pull', '520ms'],
		['card-file', '560ms'],
		['row-flash', '1200ms'],
		['frame-flash', '700ms'],
		['frame-flash-fail', '700ms'],
	])('animate-%s runs for %s on the shared ease-out curve', async (name, duration) => {
		const root = await compile(`animate-${name}`);
		const animation = decls(root, `.animate-${name}`).animation;
		expect(animation).toContain(duration);
		expect(animation).toContain('cubic-bezier(0.16, 1, 0.3, 1)');
	});

	it.each(ANIMATIONS)('animate-%s does nothing under reduced motion', async (name) => {
		const root = await compile(`animate-${name}`);
		const reduced = decls(root, `.animate-${name}`, '(prefers-reduced-motion: reduce)');
		expect(reduced.animation).toBe('none');
	});
});
