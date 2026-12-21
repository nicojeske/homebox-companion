import { describe, expect, it, vi } from 'vitest';
import { Bitmap } from './bitmap';
import { PickerDismissedError } from './link';
import { buildM110Job, jobBytes } from './m110';
import {
	SPP_SERVICE_CLASS_ID,
	webSerialTransport,
	type SerialLike,
	type SerialPortLike,
} from './webSerialLink';

/**
 * A Bluetooth RFCOMM serial port as Chrome's Web Serial API presents it: `open` makes
 * `readable` / `writable` available, the printer's bytes arrive on `readable`.
 */
function fakePort(opts: { replyToJobs?: boolean; openError?: Error } = {}) {
	const writes: Uint8Array[] = [];
	let reply: ReadableStreamDefaultController<Uint8Array> | null = null;
	let opened = false;
	const port = {
		readable: null as ReadableStream<Uint8Array> | null,
		writable: null as WritableStream<Uint8Array> | null,
		open: vi.fn(async () => {
			if (opts.openError) throw opts.openError;
			opened = true;
			port.readable = new ReadableStream<Uint8Array>({ start: (c) => void (reply = c) });
			port.writable = new WritableStream<Uint8Array>({
				write(chunk) {
					writes.push(chunk);
					// A job ends with the footer 1f f0 03 00; the printer answers done.
					if (opts.replyToJobs !== false && chunk.length > 8 && chunk.at(-3) === 0xf0)
						setTimeout(() => reply?.enqueue(Uint8Array.from([0x1a, 0x0f, 0x0c])), 1);
				},
			});
		}),
		close: vi.fn(async () => {
			opened = false;
			port.readable = null;
			port.writable = null;
		}),
		forget: vi.fn(async () => {}),
		getInfo: () => ({ bluetoothServiceClassId: SPP_SERVICE_CLASS_ID }),
	} satisfies SerialPortLike;
	return {
		port,
		writes,
		get opened() {
			return opened;
		},
		/** The printer drops the RFCOMM link. */
		drop: () => reply?.error(new DOMException('The device has been lost.', 'NetworkError')),
	};
}

function fakeSerial(remembered: SerialPortLike[], picked?: SerialPortLike) {
	return {
		getPorts: vi.fn(async () => remembered),
		requestPort: vi.fn(async () => {
			if (!picked) throw new DOMException('No port selected by the user.', 'NotFoundError');
			return picked;
		}),
	} satisfies SerialLike;
}

const job = () => buildM110Job(new Bitmap(384, 75), { speed: 1, density: 6 });

describe('Web Serial printer link', () => {
	it('reopens the remembered printer without the picker', async () => {
		const printer = fakePort();
		const serial = fakeSerial([printer.port]);

		const name = await webSerialTransport(serial).link().connect();

		expect(name).toBe('M110');
		expect(serial.requestPort).not.toHaveBeenCalled();
		expect(printer.opened).toBe(true);
	});

	it('shows the picker for Bluetooth serial ports when no printer is remembered', async () => {
		const printer = fakePort();
		const serial = fakeSerial([], printer.port);

		await webSerialTransport(serial).link().connect();

		expect(serial.requestPort).toHaveBeenCalledWith({
			filters: [{ bluetoothServiceClassId: SPP_SERVICE_CLASS_ID }],
			allowedBluetoothServiceClassIds: [SPP_SERVICE_CLASS_ID],
		});
		expect(printer.opened).toBe(true);
	});

	it('says no printer was chosen when the picker is dismissed', async () => {
		const serial = fakeSerial([]);

		await expect(webSerialTransport(serial).link().connect()).rejects.toBeInstanceOf(
			PickerDismissedError
		);
	});

	it('passes a port that fails to open on as a connect failure', async () => {
		const printer = fakePort({ openError: new DOMException('Failed to open serial port.') });

		await expect(
			webSerialTransport(fakeSerial([printer.port]))
				.link()
				.connect()
		).rejects.toThrow('Failed to open serial port.');
	});

	it('sends the whole job in one write and hears the done reply', async () => {
		const printer = fakePort();
		const link = webSerialTransport(fakeSerial([printer.port])).link();
		await link.connect();
		const sent = job();

		await link.writeJob(sent);

		expect(printer.writes).toEqual([jobBytes(sent)]);
		expect(await link.waitForDone(200)).toBe('done');
	});

	it('times out when the printer gives no done reply', async () => {
		const printer = fakePort({ replyToJobs: false });
		const link = webSerialTransport(fakeSerial([printer.port])).link();
		await link.connect();

		await link.writeJob(job());

		expect(await link.waitForDone(20)).toBe('timeout');
	});

	it('closes the port so another device can connect', async () => {
		const printer = fakePort();
		const link = webSerialTransport(fakeSerial([printer.port])).link();
		await link.connect();

		await link.close();

		expect(link.isOpen).toBe(false);
		expect(printer.port.close).toHaveBeenCalled();
		expect(printer.opened).toBe(false);
	});

	it('notices when the printer drops the link', async () => {
		const printer = fakePort();
		const link = webSerialTransport(fakeSerial([printer.port])).link();
		await link.connect();
		expect(link.isOpen).toBe(true);

		printer.drop();
		await new Promise((r) => setTimeout(r, 5));

		expect(link.isOpen).toBe(false);
		await link.close();
	});
});

describe('Web Serial pairing', () => {
	it('Set up always shows the picker', async () => {
		const remembered = fakePort();
		const serial = fakeSerial([remembered.port], fakePort().port);

		expect(await webSerialTransport(serial).pick()).toBe('M110');
		expect(serial.requestPort).toHaveBeenCalled();
	});

	it('Set up replaces the printer remembered before', async () => {
		const old = fakePort();
		const chosen = fakePort();
		const serial = fakeSerial([old.port, chosen.port], chosen.port);

		await webSerialTransport(serial).pick();

		expect(old.port.forget).toHaveBeenCalled();
		expect(chosen.port.forget).not.toHaveBeenCalled();
	});

	it('Forget drops every remembered port', async () => {
		const a = fakePort();
		const b = fakePort();

		await webSerialTransport(fakeSerial([a.port, b.port])).forget();

		expect(a.port.forget).toHaveBeenCalled();
		expect(b.port.forget).toHaveBeenCalled();
	});
});
