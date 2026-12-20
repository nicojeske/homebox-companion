import { describe, expect, it } from 'vitest';
import { setHeaderTitle, shell } from './shell.svelte';

describe('setHeaderTitle', () => {
	it('overrides the header title until its cleanup runs', () => {
		expect(shell.titleOverride).toBeNull();
		const clear = setHeaderTitle('Cable box');
		expect(shell.titleOverride).toBe('Cable box');
		clear();
		expect(shell.titleOverride).toBeNull();
	});

	it("an older page's cleanup doesn't clear a newer page's title", () => {
		const clearOld = setHeaderTitle('Old');
		const clearNew = setHeaderTitle('New');
		clearOld();
		expect(shell.titleOverride).toBe('New');
		clearNew();
		expect(shell.titleOverride).toBeNull();
	});
});

describe('More sheet state', () => {
	it('opens and closes', () => {
		shell.openMore();
		expect(shell.moreOpen).toBe(true);
		shell.closeMore();
		expect(shell.moreOpen).toBe(false);
	});
});
