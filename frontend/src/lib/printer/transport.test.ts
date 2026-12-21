import { describe, expect, it } from 'vitest';
import { printerTransport } from './transport';

const serial = { getPorts: async () => [], requestPort: async () => Promise.reject(new Error()) };
const bluetooth = { requestDevice: async () => Promise.reject(new Error()) };

describe('printer transport detection', () => {
	it('prints over Web Serial when the browser has it', () => {
		expect(printerTransport({ serial, bluetooth })?.transport).toBe('web-serial');
		expect(printerTransport({ serial, bluetooth })?.label).toBe('Web Serial');
	});

	it('falls back to Web Bluetooth in a browser without Web Serial', () => {
		expect(printerTransport({ serial: null, bluetooth })?.transport).toBe('web-bluetooth');
		expect(printerTransport({ serial: null, bluetooth })?.label).toBe('Web Bluetooth');
	});

	it('has no transport in a browser with neither (Firefox, Safari)', () => {
		expect(printerTransport({ serial: null, bluetooth: null })).toBeNull();
	});
});
