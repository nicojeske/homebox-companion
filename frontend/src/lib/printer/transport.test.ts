import { describe, expect, it } from 'vitest';
import { printerTransport } from './transport';

const serial = { getPorts: async () => [], requestPort: async () => Promise.reject(new Error()) };

describe('printer transport detection', () => {
	it('prints over Web Serial when the browser has it', () => {
		expect(printerTransport({ serial })?.transport).toBe('web-serial');
		expect(printerTransport({ serial })?.label).toBe('Web Serial');
	});

	it('has no transport in a browser without Web Serial', () => {
		expect(printerTransport({ serial: null })).toBeNull();
	});
});
