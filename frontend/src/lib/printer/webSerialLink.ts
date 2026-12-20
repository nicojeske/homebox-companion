import { ByteStreamLink, PickerDismissedError, type PrinterTransportAdapter } from './link';
import { jobBytes, type M110Job } from './m110';

/**
 * The printer link over Web Serial: the M110's Bluetooth Classic serial port (RFCOMM / SPP).
 * Chrome lists the paired printer's serial port in its own picker (separate from the BLE
 * scanner's Web Bluetooth picker) and remembers the choice per browser; `getPorts()` hands it
 * back without the picker where the browser allows. The whole job goes out in one write: RFCOMM
 * does its own flow control.
 */

/** The Serial Port Profile's service class. */
export const SPP_SERVICE_CLASS_ID = '00001101-0000-1000-8000-00805f9b34fb';

/** Web Serial does not tell the device's name; the companion only drives the M110. */
const PRINTER_NAME = 'M110';

/** Meaningless over Bluetooth RFCOMM, but `open` needs one. */
const BAUD_RATE = 115200;

const PORT_REQUEST = {
	filters: [{ bluetoothServiceClassId: SPP_SERVICE_CLASS_ID }],
	allowedBluetoothServiceClassIds: [SPP_SERVICE_CLASS_ID],
};

/** The parts of a Web Serial `SerialPort` the link uses (TypeScript's DOM lib lacks the API). */
export interface SerialPortLike {
	readonly readable: ReadableStream<Uint8Array> | null;
	readonly writable: WritableStream<Uint8Array> | null;
	open(options: { baudRate: number }): Promise<void>;
	close(): Promise<void>;
	/** Chrome 103+: revoke this origin's access to the port. */
	forget?(): Promise<void>;
	getInfo(): { bluetoothServiceClassId?: string | number };
}

/** The parts of `navigator.serial` the link uses. */
export interface SerialLike {
	getPorts(): Promise<SerialPortLike[]>;
	requestPort(options: typeof PORT_REQUEST): Promise<SerialPortLike>;
}

/** `navigator.serial`, or null in a browser without Web Serial. */
export function browserSerial(): SerialLike | null {
	if (typeof navigator === 'undefined') return null;
	return (navigator as Navigator & { serial?: SerialLike }).serial ?? null;
}

function isSppPort(port: SerialPortLike): boolean {
	return (
		String(port.getInfo().bluetoothServiceClassId ?? '').toLowerCase() === SPP_SERVICE_CLASS_ID
	);
}

async function requestPrinterPort(serial: SerialLike): Promise<SerialPortLike> {
	try {
		return await serial.requestPort(PORT_REQUEST);
	} catch (error) {
		if (error instanceof DOMException && error.name === 'NotFoundError') {
			throw new PickerDismissedError({ cause: error });
		}
		throw error;
	}
}

/** The port this origin was granted before; the companion only ever asks for the printer's. */
async function rememberedPort(serial: SerialLike): Promise<SerialPortLike | null> {
	const ports = await serial.getPorts();
	return ports.find(isSppPort) ?? ports[0] ?? null;
}

class WebSerialLink extends ByteStreamLink {
	#port: SerialPortLike | null = null;
	#writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
	#reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
	#reading: Promise<void> | null = null;
	#open = false;

	constructor(private readonly serial: SerialLike) {
		super();
	}

	get isOpen(): boolean {
		return this.#open;
	}

	async connect(): Promise<string> {
		const port = (await rememberedPort(this.serial)) ?? (await requestPrinterPort(this.serial));
		await port.open({ baudRate: BAUD_RATE });
		this.#port = port;
		if (!port.readable || !port.writable) {
			await this.close();
			throw new Error('The printer port opened without a data stream');
		}
		this.#writer = port.writable.getWriter();
		this.#reader = port.readable.getReader();
		this.#open = true;
		this.#reading = this.#readLoop(this.#reader);
		return PRINTER_NAME;
	}

	async #readLoop(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				if (value) this.received(value);
			}
		} catch {
			// The printer or the browser dropped the link; isOpen says so.
		} finally {
			this.#open = false;
			reader.releaseLock();
		}
	}

	protected async sendJob(job: M110Job): Promise<void> {
		await this.send(jobBytes(job));
	}

	protected async send(bytes: Uint8Array): Promise<void> {
		if (!this.#writer || !this.#open) throw new Error('The printer link is closed');
		await this.#writer.write(bytes);
	}

	async close(): Promise<void> {
		this.#open = false;
		const port = this.#port;
		this.#port = null;
		try {
			await this.#reader?.cancel();
			await this.#reading;
		} catch {
			// Already gone.
		}
		try {
			this.#writer?.releaseLock();
		} catch {
			// Already released.
		}
		this.#reader = null;
		this.#writer = null;
		this.#reading = null;
		try {
			await port?.close();
		} catch {
			// Closed by the browser when the printer dropped the link.
		}
	}
}

export function webSerialTransport(serial: SerialLike): PrinterTransportAdapter {
	return {
		transport: 'web-serial',
		label: 'Web Serial',
		async pick() {
			const chosen = await requestPrinterPort(serial);
			// One printer per browser: drop any other port granted before, so reopening finds this one.
			for (const port of await serial.getPorts()) if (port !== chosen) await port.forget?.();
			return PRINTER_NAME;
		},
		async forget() {
			for (const port of await serial.getPorts()) await port.forget?.();
		},
		link: () => new WebSerialLink(serial),
	};
}
