import { describe, expect, it } from 'vitest';
import { PhoneBarHost } from './phoneBar.svelte';

describe('PhoneBarHost', () => {
	it('has no bar until a screen registers one', () => {
		expect(new PhoneBarHost().bar).toBeNull();
	});

	it('shows what the screen’s getter says, following it, and null puts the tabs back', () => {
		const host = new PhoneBarHost();
		let count: number | null = 3;
		host.use(() => (count === null ? null : { count, onleave: () => {} }));
		expect(host.bar?.count).toBe(3);
		count = null;
		expect(host.bar).toBeNull();
	});

	it('the registration ends with its cleanup, and only its own', () => {
		const host = new PhoneBarHost();
		const stop = host.use(() => ({ count: 1, onleave: () => {} }));
		const other = host.use(() => ({ count: 2, onleave: () => {} }));
		stop();
		expect(host.bar?.count).toBe(2);
		other();
		expect(host.bar).toBeNull();
	});
});
