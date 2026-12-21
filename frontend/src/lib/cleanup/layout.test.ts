import { describe, expect, it } from 'vitest';
import { cleanupLayout, cleanupScreen } from './layout';

describe('cleanupLayout', () => {
	it('pushes screens below 1024px, a list and a fix pane to 1280px, three panes from there', () => {
		expect(cleanupLayout({ wide: false, split: false })).toBe('single');
		expect(cleanupLayout({ wide: true, split: false })).toBe('stack');
		expect(cleanupLayout({ wide: true, split: true })).toBe('split');
	});
});

describe('cleanupScreen', () => {
	it("is Home, a kind's list or the fix by how deep the route goes", () => {
		expect(cleanupScreen({})).toBe('home');
		expect(cleanupScreen({ kind: 'noPhoto' })).toBe('list');
		expect(cleanupScreen({ kind: 'noPhoto', subject: 'abc' })).toBe('fix');
	});
});
