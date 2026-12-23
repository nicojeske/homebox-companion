#!/usr/bin/env node
/**
 * Prints a page-audit JS expression for the browser (Orca `eval --expression`, Playwright
 * `page.evaluate`). It returns a JSON string with what DESIGN.md forbids on the current page:
 *   smallText     text under 12px
 *   smallTargets  interactive elements under 44x44, counting an absolute ::before/::after hit area
 *                 (a label[for] whose control is at least 44x44 is not counted)
 *   overflow      document wider than the viewport (scrollWidth > innerWidth)
 *   filteredImgs  <img> with a filter, blend mode or opacity
 *   sparkles      count of sparkle icons
 *   offPalette    saturated colours whose hue matches no colour token (frontend/src/lib/theme/tokens.js)
 *   offFonts      font families other than the token families
 * plus darkReader (must be null) and the theme, so a Dark Reader repaint is never audited.
 *
 *   node scripts/live/audit.mjs > audit.js
 */
import { colors, fontFamily } from '../../frontend/src/lib/theme/tokens.js';

/** [hue, chroma] of a #rrggbb colour; chroma is max-min channel on 0..255. */
function hueChroma(hex) {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	const mx = Math.max(r, g, b);
	const d = mx - Math.min(r, g, b);
	if (d === 0) return [0, 0];
	let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
	h *= 60;
	return [h < 0 ? h + 360 : h, d];
}

// Hues of every token with a visible tint, both themes.
const tokenHues = [
	...new Set(
		Object.values(colors)
			.flatMap((roles) => Object.values(roles))
			.map(hueChroma)
			.filter(([, c]) => c >= 20)
			.map(([h]) => Math.round(h))
	)
];
const fonts = Object.values(fontFamily).map((stack) => stack[0].replace(/["']/g, ''));

const audit = (TOKEN_HUES, FONTS) => {
	const HUE_TOLERANCE = 15;
	const MIN_CHROMA = 30;
	const vis = (e) => {
		const r = e.getBoundingClientRect();
		const cs = getComputedStyle(e);
		return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0;
	};
	const label = (e) =>
		e.tagName + ' "' + String(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || '').trim().slice(0, 30) + '"';
	const hue = (r, g, b) => {
		const mx = Math.max(r, g, b);
		const d = mx - Math.min(r, g, b);
		let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
		h *= 60;
		return [h < 0 ? h + 360 : h, d];
	};
	const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
	const out = {
		path: location.pathname + location.search,
		theme: document.documentElement.dataset.theme,
		darkReader: document.documentElement.getAttribute('data-darkreader-mode'),
		coarse: matchMedia('(pointer: coarse)').matches,
		overflow: document.documentElement.scrollWidth > innerWidth ? `${document.documentElement.scrollWidth}/${innerWidth}` : null,
		smallText: new Set(),
		smallTargets: new Set(),
		offPalette: new Set(),
		offFonts: new Set(),
		filteredImgs: new Set(),
		sparkles: document.querySelectorAll('.lucide-sparkles, .lucide-sparkle, [class*=sparkle]').length
	};
	for (const e of [...document.querySelectorAll('body *')].filter(vis)) {
		const cs = getComputedStyle(e);
		if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
			const fs = parseFloat(cs.fontSize);
			if (fs < 12) out.smallText.add(`${label(e)} ${fs}px`);
			const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
			if (!FONTS.includes(fam)) out.offFonts.add(`${label(e)} ${fam}`);
		}
		for (const p of ['color', 'backgroundColor', 'borderTopColor', 'outlineColor']) {
			if (p === 'borderTopColor' && !(parseFloat(cs.borderTopWidth) > 0)) continue;
			if (p === 'outlineColor' && cs.outlineStyle === 'none') continue;
			const m = cs[p].match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
			if (!m || (m[4] !== undefined && +m[4] < 0.05)) continue;
			const [h, chroma] = hue(+m[1], +m[2], +m[3]);
			if (chroma < MIN_CHROMA) continue;
			if (TOKEN_HUES.every((t) => hueGap(h, t) > HUE_TOLERANCE)) out.offPalette.add(`${label(e)} ${p}=${cs[p]}`);
		}
		if (e.tagName === 'IMG' && (cs.filter !== 'none' || cs.mixBlendMode !== 'normal' || parseFloat(cs.opacity) < 1))
			out.filteredImgs.add(`${label(e)} filter=${cs.filter} blend=${cs.mixBlendMode} opacity=${cs.opacity}`);
	}
	const interactive =
		'a[href], button, input:not([type=hidden]), select, textarea, summary, label[for], [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio]';
	// A label whose control is itself a full-size target adds no tap target of its own.
	const fullSize = (c) => c && c.getBoundingClientRect().width >= 44 && c.getBoundingClientRect().height >= 44;
	for (const e of [...document.querySelectorAll(interactive)].filter(vis)) {
		if (e.closest('[inert]')) continue;
		if (e.tagName === 'LABEL' && fullSize(e.control)) continue;
		const r = e.getBoundingClientRect();
		let [w, h] = [r.width, r.height];
		for (const ps of ['::before', '::after']) {
			const pc = getComputedStyle(e, ps);
			if (pc.content === 'none' || pc.position !== 'absolute') continue;
			const [pw, ph, top, left] = [pc.width, pc.height, pc.top, pc.left].map(parseFloat);
			if (pw) w = Math.max(w, pw);
			if (ph) h = Math.max(h, ph);
			if (!ph && top < 0) h = Math.max(h, r.height - 2 * top);
			if (!pw && left < 0) w = Math.max(w, r.width - 2 * left);
		}
		if (w < 44 || h < 44)
			out.smallTargets.add(
				`${label(e)} ${Math.round(r.width)}x${Math.round(r.height)}` +
					(w !== r.width || h !== r.height ? ` (hit ${Math.round(w)}x${Math.round(h)})` : '')
			);
	}
	for (const k of Object.keys(out)) if (out[k] instanceof Set) out[k] = [...out[k]].slice(0, 40);
	return JSON.stringify(out, null, 1);
};

process.stdout.write(`(${audit.toString()})(${JSON.stringify(tokenHues)}, ${JSON.stringify(fonts)})\n`);
