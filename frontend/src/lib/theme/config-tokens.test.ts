import { describe, expect, it } from 'vitest';
import config from '../../../tailwind.config.js';

/**
 * tokens.js is the single source of the design tokens; tailwind-plugin.js exposes them. The values
 * still written straight into tailwind.config.js are legacy, listed here so the list only shrinks:
 * a new key fails (put it in tokens.js and expose it from the plugin), and a key you retire must
 * leave this list in the same commit.
 */
const LEGACY: Record<string, string[]> = {
	fontSize: [
		'display',
		'h1',
		'h2',
		'h3',
		'h4',
		'body-lg',
		'body-sm',
		'xs-tight',
		'sm-tight',
		'md-tight',
		'xxs',
	],
	fontFamily: ['sans', 'mono'],
	borderRadius: ['lg', 'xl', '2xl', '3xl', '4xl', 'pill'],
	spacing: [
		'4.5',
		'5.5',
		'7.5',
		'8.5',
		'11',
		'touch',
		'button-primary',
		'search-field',
		'sidebar',
		'sidebar-inset',
		'top-bar-clearance',
		'print-head',
	],
	minHeight: ['touch'],
	minWidth: ['touch'],
	zIndex: ['modal', 'overlay'],
	boxShadow: ['sm', 'DEFAULT', 'md', 'lg', 'xl'],
	animation: [
		'fade-in',
		'slide-up',
		'slide-down',
		'scale-in',
		'shimmer',
		'pulse-slow',
		'pop',
		'typing-dot',
		'toast-in',
		'toast-out',
		'progress-shrink',
		'draw-check',
		'scale-up',
		'fade-slide-in',
	],
	keyframes: [
		'fadeIn',
		'slideUp',
		'slideDown',
		'scaleIn',
		'shimmer',
		'pop',
		'dotPulse',
		'toastSlideDown',
		'toastFadeOut',
		'progressShrink',
		'drawCheck',
		'scaleUp',
		'fadeSlideIn',
	],
	transitionDuration: ['fast', 'DEFAULT', 'slow'],
};

const extend = (config.theme?.extend ?? {}) as Record<string, Record<string, unknown>>;

describe('tailwind.config.js holds no new tokens', () => {
	it('adds no theme section beyond the legacy ones', () => {
		expect(Object.keys(extend).sort()).toEqual(Object.keys(LEGACY).sort());
	});

	it.each(Object.keys(LEGACY))('%s keeps only its legacy keys', (section) => {
		expect(Object.keys(extend[section] ?? {}).sort()).toEqual([...LEGACY[section]].sort());
	});
});
